// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antworten 117 und
// 122): Eine Datei, die ihrem Namen nach zu einer Tabelle gehört, nach ihrem
// Dateikopf aber nicht, wird immer genannt. Hier an der Konsistenz-Prüfung und
// an der Vorschau eines Pakets.
//
// Echte Dateien in temporären Ordnern; der Dateizugriff kann nur lesen.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';

import { pruefeKonsistenz } from '../../src/main/database/konsistenz-pruefung.js';
import { EINLESE_CODES } from '../../src/main/database/paket-einlesen-plan.js';
import { raeumeEinlesenAuf, aufbau, paket, bestand } from './paket-einlesen-aufbau.js';
import {
  raeumeAuf,
  bereich,
  lege,
  sichtVon,
  datensatz,
  NUR_LESEN,
  LIBRARY_SEGMENT,
} from './paket-bereich-helfer.js';

const TEIL = 'konsistenzTeilAusgelassen';

afterEach(async () => {
  await raeumeEinlesenAuf();
  raeumeAuf();
});

const zwei = (n) => [
  ...datensatz(`r-0000${n}`, `Wert ${n}`),
  ...datensatz(`r-0000${n + 1}`, `Wert ${n + 1}`),
];

// Sechs Datensätze in drei Dateien; `zeilen` setzt die Zuordnungs-Zeile je
// Datei, `null` lässt sie weg.
function dreiDateien(zeilen = {}) {
  const wurzel = bereich();
  const zeile = (n) => {
    const text = n in zeilen ? zeilen[n] : `v1|${n}|Werte`;
    return text === null ? [] : [`doc-part: ${text}`];
  };
  const kopf = ['---', ...zeile(1), 'db-table:', '  fields:', '    - name: wert', '  lastId: 6'];
  lege(wurzel, 'Werte.md', [...kopf, '---', '', '```perspective-records', ...zwei(1), '']);
  lege(wurzel, 'Werte•part-00002.md', ['---', ...zeile(2), 'art: teil', '---', ...zwei(3), '']);
  lege(wurzel, 'Werte•part-00003.md', [
    '---',
    ...zeile(3),
    'art: teil',
    '---',
    ...zwei(5),
    '```',
    '',
  ]);
  return wurzel;
}

async function pruefe(wurzel) {
  const r = await pruefeKonsistenz({ fsp: NUR_LESEN, wurzel, sicht: await sichtVon(wurzel) });
  expect(r.status).toBe('ready');
  return {
    datensaetze: r.tabellen.map((t) => t.datensaetze),
    teile: r.befunde
      .filter((b) => b.code === TEIL)
      .map((b) => [b.tabelle, path.basename(b.datei), b.wert, b.grund]),
  };
}

describe('Konsistenz-Prüfung: ausgelassene Teil-Dateien (Antworten 117 und 122)', () => {
  it('Teil 2 nennt Position 9: genau ein Befund mit dem Namen der Datei', async () => {
    const r = await pruefe(dreiDateien({ 2: 'v1|9|Werte' }));
    // Der Lese-Weg nimmt die Datei mit, nur das Schreiben wird abgewiesen.
    expect(r.datensaetze).toEqual([6]);
    expect(r.teile).toEqual([
      ['Werte', 'Werte•part-00002.md', 'Werte•part-00002.md', 'anderePosition'],
    ]);
  });

  it('Teil 3 ohne Zuordnungs-Zeile: ein Befund an Teil 3', async () => {
    const r = await pruefe(dreiDateien({ 3: null }));
    expect(r.datensaetze).toEqual([4]);
    expect(r.teile).toEqual([
      ['Werte', 'Werte•part-00003.md', 'Werte•part-00003.md', 'ohneZuordnung'],
    ]);
  });

  it('Kopf-Datei ohne Zuordnungs-Zeile: je ausgelassener Datei ein Befund', async () => {
    const r = await pruefe(dreiDateien({ 1: null }));
    expect(r.teile.map(([, datei, , grund]) => [datei, grund])).toEqual([
      ['Werte•part-00002.md', 'kopfUngeteilt'],
      ['Werte•part-00003.md', 'kopfUngeteilt'],
    ]);
  });

  it('eine vollständige Tabelle hat keinen solchen Befund', async () => {
    const r = await pruefe(dreiDateien());
    expect(r).toEqual({ datensaetze: [6], teile: [] });
  });
});

describe('Einlesen: ein Paket mit ausgelassener Teil-Datei (Antwort 122)', () => {
  // Ohne Abweisung käme das Teil als gewöhnliches Dokument in den Bereich, und
  // sein Datensatz fehlte in der Tabelle, ohne dass es jemand erführe.
  for (const [fall, segment, grund] of [
    [
      'ohne Zuordnungs-Zeile',
      LIBRARY_SEGMENT.replace('doc-part: v1|2|Library', 'art: teil'),
      'ohneZuordnung',
    ],
    ['mit anderer Position', LIBRARY_SEGMENT.replace('v1|2|', 'v1|9|'), 'anderePosition'],
  ])
    it(`Teil ${fall}: die Vorschau weist ab und schreibt nichts`, async () => {
      const a = await aufbau();
      const vorher = bestand(a.wurzel);
      const paketPfad = await paket({ 'Library•part-00002.md': segment });
      const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
      expect(plan).toMatchObject({ ok: false, code: EINLESE_CODES.datenRegelwidrig });
      const teile = plan.befunde.filter((b) => b.code === TEIL);
      expect(teile.map((b) => [b.datei, b.grund])).toEqual([['Library•part-00002.md', grund]]);
      expect(bestand(a.wurzel)).toEqual(vorher);
    });
});
