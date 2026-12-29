// 4T-002409: Ein Wert, der seine Pflicht-Angabe oder die Prüfregel seines
// Feldes verletzt, fällt beim Lesen aus abgeleiteten Ergebnissen; der Datensatz
// und sein Text bleiben.
//
// Gemessen am Erzeuger aller Abfragen (`frontmatterQueryFor`), am Leser der
// Datensatz-Ebene (`readRecordTable`) und am Entwurfs-Datensatz der
// Einzel-Maske (`entwurfAlsDatensatz`), über echten Wegwerf-Ordnern und dem
// echten Index (Muster `db-kartei-abfrage.test.js`). Jeder Fall läuft in beiden
// Ablage-Formen mit denselben Werten.
//
// **Der Bestand:** fünf Datensätze der Gruppe «A»: einer gültig, einer mit der
// Menge -500 gegen die Regel «value >= 0», einer mit einem klein geschriebenen
// Ort gegen dessen Regel, einer mit leeren Pflicht-Angaben und einer mit einer
// Menge, die keine Zahl ist. Der Typ-Fall ist das Vorbild und die Gegenprobe.
// Dazu die Ränder: ein Wahrheitswert mit Pflicht-Angabe, ein Textfeld ohne
// Pflicht mit einer unlesbaren Regel, ein Datei-Verweis mit Pflicht und Regel
// und eine Datensatz-Regel der Tabelle, die jeder Datensatz verletzt.
//
// Vor der Behebung legte der Leser allein den Typ aus; zehn der Fälle unten
// waren an jenem Stand rot (Rot-Probe vom 2026-12-16 und 2026-12-19).
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { backlinksFor, frontmatterQueryFor, releaseRoot } from '../../src/main/backlinks.js';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';

const require_ = createRequire(import.meta.url);
const { vergissAlleDefinitionen } = require_('../../src/main/index/datensatz-erfassung.js');
const { vergissAlleKarteiTabellen } = require_('../../src/main/index/karteikarten-erfassung.js');
const { readRecordTable, entwurfAlsDatensatz, clearCaches } = require_(
  '../../src/main/index/record-table-read.js',
);
const { parseTableDefinition } = require_('../../src/shared/database/table-definition.js');
const { parseRecordBlock } = require_('../../src/shared/database/record-block.js');
const { bereiteLesePruefung } = require_('../../src/shared/database/record-lese-pruefung.js');

let wurzeln = [];

afterEach(async () => {
  vergissAlleDefinitionen();
  vergissAlleKarteiTabellen();
  clearCaches();
  const gemerkt = merkeZwischenspeicher(wurzeln);
  vi.useFakeTimers();
  for (const w of wurzeln) releaseRoot(w);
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

// Kennung, Gruppe, Menge, Ort, Stück, Aktiv, Notiz, Beleg
const DATEN = [
  ['r-00001', 'A', '100', 'Basel', '1', '', 'frei', 'Notiz'],
  ['r-00002', 'A', '-500', 'Bern', '1', '', '', ''],
  ['r-00003', 'A', '40', 'bern', '1', '', '', 'notiz'],
  ['r-00004', 'A', '10', '', '', '', '', 'Notiz'],
  ['r-00005', 'A', 'viele', 'Chur', '1', '', '', 'Notiz'],
];
const FELDER = ['Gruppe', 'Menge', 'Ort', 'Stueck', 'Aktiv', 'Notiz', 'Beleg'];

const kopf = (form) =>
  [
    '---',
    'db-table:',
    ...(form === 'cards' ? ['  storage: cards'] : []),
    '  fields:',
    '    - name: Gruppe',
    '    - name: Menge',
    '      type: number',
    "      check: 'value >= 0'",
    '    - name: Ort',
    '      required: true',
    "      check: '/^[A-Z].*$/'",
    '    - name: Stueck',
    '      type: number',
    '      required: true',
    // Pflicht gilt nie für den Wahrheitswert: Die leere Zelle ist «nein».
    '    - name: Aktiv',
    '      type: boolean',
    '      required: true',
    // Ohne Pflicht; die Regel lässt sich nicht lesen und entfällt mit einem Hinweis.
    '    - name: Notiz',
    "      check: '/[/'",
    // Ein Datei-Verweis: Pflicht und Regel prüfen seinen Text.
    '    - name: Beleg',
    '      type: link',
    '      required: true',
    "      check: '/^N/'",
    // Eine Datensatz-Regel, die jeder Datensatz verletzt; sie wirkt beim Lesen nicht.
    '  checks:',
    "    - 'Stueck >= 5'",
    '  display: Ort',
    '  lastId: 5',
    '---',
    '',
  ].join('\n');

const BLOCK = [
  ...DATEN.flatMap(([id, ...zellen]) => [`|- id="${id}"`, ...zellen.map((z) => `| ${z}`)]),
].join('\n');

async function bereich(form) {
  const wurzel = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-lesen-')));
  wurzeln.push(wurzel);
  const ordner = path.join(wurzel, 'Lager');
  fs.mkdirSync(ordner);
  const tabelle = path.join(ordner, 'Lager.md');
  if (form === 'cards') {
    fs.writeFileSync(tabelle, kopf(form), 'utf8');
    for (const [id, ...zellen] of DATEN) {
      const text = [
        '---',
        `db-record: ${id}`,
        ...FELDER.map((feld, i) => `${feld}: ${zellen[i]}`),
        '---',
        '',
      ].join('\n');
      fs.writeFileSync(path.join(ordner, `Karte ${id}.md`), text, 'utf8');
    }
  } else {
    fs.writeFileSync(
      tabelle,
      `${kopf(form)}\n\`\`\`perspective-records\n${BLOCK}\n\`\`\`\n`,
      'utf8',
    );
  }
  const notiz = path.join(wurzel, 'Notiz.md');
  fs.writeFileSync(notiz, '# Notiz\n', 'utf8');
  let stand = backlinksFor(notiz, undefined, wurzel);
  for (let i = 0; i < 500 && stand.status === 'indexing'; i++) {
    await new Promise((r) => setTimeout(r, 10));
    stand = backlinksFor(notiz, undefined, wurzel);
  }
  expect(stand.status).toBe('ready');
  const satz = (id) => readRecordTable(wurzel, 'Lager').records.find((r) => r.id === id);
  return {
    satz,
    wert: (id, feld) => satz(id).values.get(feld),
    entwurf: (id, texte) => entwurfAlsDatensatz(wurzel, 'Lager', id, texte).record,
    zeilen: (abfrage) => {
      const rs = frontmatterQueryFor(notiz, abfrage, wurzel, undefined, 'de-DE', null).resultSet;
      expect(rs.state.queryError).toBeNull();
      return rs;
    },
  };
}

const ids = (rs) => rs.rows.map((r) => r.origin.id);

describe.each([
  ['Tabellen-Form', 'table'],
  ['Kartei-Form', 'cards'],
])('Lesen in der %s (4T-002409)', (_titel, form) => {
  it('eine verletzte Prüfregel lässt den Zahlwert entfallen', async () => {
    const b = await bereich(form);
    expect(b.wert('r-00002', 'menge')).toBeNull();
  });

  it('eine verletzte Prüfregel lässt den Textwert entfallen', async () => {
    const b = await bereich(form);
    expect(b.wert('r-00003', 'ort')).toBeNull();
  });

  it('der verletzende Wert fließt nicht in die Summe', async () => {
    const b = await bereich(form);
    const rs = b.zeilen('TABLE RECORDS sum(Menge) FROM "Lager" GROUP BY Gruppe');
    expect(rs.groups.map((g) => g.aggregates || g.values)).toEqual([[150]]);
  });

  it('der verletzende Wert erfüllt keine Bedingung', async () => {
    const b = await bereich(form);
    expect(ids(b.zeilen('LIST RECORDS FROM "Lager" WHERE Menge < 50'))).toEqual([
      'r-00003',
      'r-00004',
    ]);
  });

  it('Gegenprobe: Der Datensatz mit dem verletzenden Wert bleibt in der Trefferliste', async () => {
    const b = await bereich(form);
    expect(ids(b.zeilen('LIST RECORDS FROM "Lager"')).sort()).toEqual(DATEN.map((d) => d[0]));
  });

  it('Gegenprobe: Ein Typ-Fehler ist beim Lesen fehlend wie zuvor', async () => {
    const b = await bereich(form);
    expect(b.wert('r-00005', 'menge')).toBeNull();
  });

  it('eine leere Pflicht-Angabe vom Typ Text ist fehlend und zählt nicht mit', async () => {
    const b = await bereich(form);
    const rs = b.zeilen('TABLE RECORDS count(Ort) FROM "Lager" WHERE Menge = 10 GROUP BY Gruppe');
    expect([b.wert('r-00004', 'ort'), rs.groups.map((g) => g.aggregates || g.values)]).toEqual([
      null,
      [[0]],
    ]);
  });

  it('Gegenprobe: Eine leere Pflicht-Angabe vom Typ Zahl ist fehlend wie zuvor', async () => {
    const b = await bereich(form);
    expect(b.wert('r-00004', 'stueck')).toBeNull();
  });

  it('Gegenprobe: Gültige Werte bleiben', async () => {
    const b = await bereich(form);
    expect([b.wert('r-00001', 'menge'), b.wert('r-00001', 'ort')]).toEqual([100, 'Basel']);
  });

  it('der Text des Datensatzes bleibt, wie er geschrieben steht: Zellen und Anzeige-Form', async () => {
    const b = await bereich(form);
    const [zwei, drei] = [b.satz('r-00002'), b.satz('r-00003')];
    expect([zwei.texts[1], drei.texts[2], drei.display, b.satz('r-00004').display]).toEqual([
      '-500',
      'bern',
      'bern',
      null,
    ]);
  });

  it('ein leerer Text in einem Feld ohne Pflicht bleibt der leere Text', async () => {
    const b = await bereich(form);
    expect(b.wert('r-00002', 'notiz')).toBe('');
  });

  it('eine unlesbare Regel entfällt und bricht das Lesen nicht ab; der Wert bleibt', async () => {
    const b = await bereich(form);
    expect(b.wert('r-00001', 'notiz')).toBe('frei');
  });

  it('die Pflicht-Angabe gilt nie für den Wahrheitswert: Die leere Zelle bleibt «nein»', async () => {
    const b = await bereich(form);
    expect(b.wert('r-00001', 'aktiv')).toBe(false);
  });

  it('eine Datensatz-Regel der Tabelle wirkt beim Lesen nicht', async () => {
    const b = await bereich(form);
    // «Stueck >= 5» verletzt jeder Datensatz; der Wert bleibt trotzdem.
    expect([b.wert('r-00001', 'stueck'), b.wert('r-00002', 'stueck')]).toEqual([1, 1]);
  });

  it('ein Datei-Verweis: gefüllt löst er auf wie zuvor, leer mit Pflicht und regelwidrig ist er fehlend', async () => {
    const b = await bereich(form);
    expect(b.wert('r-00001', 'beleg')).toMatchObject({ kind: 'link', name: 'Notiz' });
    expect([b.wert('r-00002', 'beleg'), b.wert('r-00003', 'beleg')]).toEqual([null, null]);
    expect(b.satz('r-00003').texts[6]).toBe('notiz');
  });

  it('der Entwurf einer Maske rechnet wie der gelesene Datensatz', async () => {
    const b = await bereich(form);
    const verletzt = b.entwurf('r-00001', { Menge: '-5', Ort: 'chur', Notiz: '', Beleg: 'notiz' });
    expect(['menge', 'ort', 'notiz', 'beleg'].map((f) => verletzt.values.get(f))).toEqual([
      null,
      null,
      '',
      null,
    ]);
    // Die Anzeige-Form folgt dem Text des Entwurfs, nicht der Prüfung.
    expect(verletzt.display).toBe('chur');
    expect(b.entwurf('r-00001', { Ort: '' }).values.get('ort')).toBeNull();
    const gueltig = b.entwurf('r-00002', { Menge: '7', Ort: 'Chur' });
    expect([gueltig.values.get('menge'), gueltig.values.get('ort'), gueltig.display]).toEqual([
      7,
      'Chur',
      'Chur',
    ]);
    // Ein Feld ohne Entwurf trägt die Prüfung aus dem Bestand.
    expect(b.entwurf('r-00002', { Ort: 'Chur' }).values.get('menge')).toBeNull();
  });
});

describe('Die Lese-Prüfung selbst (4T-002409)', () => {
  const felder = (liste) => parseTableDefinition({ 'db-table': { fields: liste } }).fields;

  it('ohne Pflicht-Angabe und ohne Regel gibt es nichts zu prüfen', () => {
    const pruefung = bereiteLesePruefung(felder([{ name: 'A' }, { name: 'B', type: 'number' }]));
    expect([pruefung.aktiv, pruefung.faelltAus(0, ''), pruefung.faelltAus(1, '-5')]).toEqual([
      false,
      false,
      false,
    ]);
    expect(bereiteLesePruefung(null).aktiv).toBe(false);
  });

  it('je Feld-Liste wird einmal vorbereitet', () => {
    const liste = felder([{ name: 'A', required: true }]);
    expect(bereiteLesePruefung(liste)).toBe(bereiteLesePruefung(liste));
  });

  it('eine Regel wird auf einen leeren Wert und auf einen Typ-Fehler nicht angewandt', () => {
    const pruefung = bereiteLesePruefung(
      felder([
        { name: 'Menge', type: 'number', check: 'value >= 0' },
        { name: 'Ort', check: '/^[A-Z]/' },
      ]),
    );
    expect(
      [
        [0, ''],
        [0, 'viele'],
        [0, '3'],
        [0, '-3'],
        [1, ''],
        [1, '   '],
        [1, 'Bern'],
        [1, 'bern'],
      ].map(([i, text]) => pruefung.faelltAus(i, text)),
    ).toEqual([false, false, false, true, false, false, false, true]);
  });

  it('ein Wahrheitswert: Pflicht greift nie, eine Regel sieht auch die leere Zelle', () => {
    const pruefung = bereiteLesePruefung(
      felder([
        { name: 'Aktiv', type: 'boolean', required: true },
        { name: 'Zugestimmt', type: 'boolean', check: 'value' },
      ]),
    );
    expect([
      pruefung.faelltAus(0, ''),
      pruefung.faelltAus(1, ''),
      pruefung.faelltAus(1, 'x'),
    ]).toEqual([false, true, false]);
  });

  it('eine defekte Regel wirft nicht; sie gilt als verletzt wie im Auswerter', () => {
    const defekt = [
      { name: 'A', checks: [{ art: 'expr', quelle: 'kaputt', ast: null }] },
      { name: 'B', checks: [{ art: 'unbekannt', quelle: '?' }] },
      { name: 'C', checks: [null] },
    ];
    const pruefung = bereiteLesePruefung(defekt);
    expect([0, 1, 2].map((i) => pruefung.faelltAus(i, 'Wert'))).toEqual([true, true, true]);
    // Ohne Wert wird auch eine defekte Regel nicht gefragt.
    expect(pruefung.faelltAus(0, '')).toBe(false);
  });
});

describe('Gegenprobe Anzeige', () => {
  it('der Datensatz-Block wendet beide Prüfungen an, sobald er die Felder kennt', () => {
    const { fields } = parseTableDefinition({
      'db-table': {
        fields: [
          { name: 'Gruppe' },
          { name: 'Menge', type: 'number', check: 'value >= 0' },
          { name: 'Ort', required: true },
        ],
      },
    });
    // Das Vorbild der Bedeutung: dieselbe Auswertung in der Lese-Ansicht.
    const { records } = parseRecordBlock('|- id="r-00002"\n| A\n| -500\n|', fields);
    expect(records[0].cells.map((z) => [z.value, z.error !== null])).toEqual([
      ['A', false],
      [null, true],
      [null, true],
    ]);
  });
});

// Zusammenführung mit dem Zug (4T-003206 trifft 4T-002409): Im Datensatz-Block
// sehen Wert, Pflicht-Angabe und Feld-Regel den sichtbaren Text, also den Text
// ohne private Kommentare; die Lese-Prüfung der Abfrage hält dieselbe Bedeutung
// ein wie der Datensatz-Block der Lese-Ansicht.
describe('Lese-Prüfung am sichtbaren Text des Datensatz-Blocks', () => {
  const KOPF = [
    '---',
    'db-table:',
    '  fields:',
    '    - name: Ort',
    '      required: true',
    "      check: '/^[A-Z][a-z]+$/'",
    '    - name: Menge',
    '      type: number',
    "      check: 'value >= 0'",
    '    - name: Beleg',
    '      type: link',
    "      check: '/^N[a-z]+$/'",
    '  display: Ort',
    '  lastId: 3',
    '---',
    '',
  ].join('\n');
  const ZEILEN = [
    '|- id="r-00001"',
    '| Basel %%intern%%',
    '| 5 %%geschätzt%%',
    '| Notiz %%geheim%%',
    '|- id="r-00002"',
    '| %%nur intern%%',
    '| -5 %%Rückgabe%%',
    '| notiz %%klein%%',
    '|- id="r-00003"',
    '| bern %%klein%%',
    '| 7',
    '| Nirgends %%geheim%%',
  ].join('\n');

  async function kommentarBereich(form = 'table') {
    const wurzel = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-lesen-')));
    wurzeln.push(wurzel);
    const ordner = path.join(wurzel, 'Lager');
    fs.mkdirSync(ordner);
    const datei = path.join(ordner, 'Lager.md');
    if (form === 'cards') {
      const kopf = KOPF.replace('db-table:\n', 'db-table:\n  storage: cards\n').replace(
        '  display: Ort\n',
        '    - name: Quelle\n      type: link\n  display: Ort\n',
      );
      fs.writeFileSync(datei, kopf, 'utf8');
      const karte = ['---', 'db-record: r-00001', 'Ort: Basel', 'Menge: 5'];
      fs.writeFileSync(
        path.join(ordner, 'Karte 1.md'),
        [...karte, 'Beleg: Notiz %%geheim%%', 'Quelle: Notiz %%offen%%', '---', ''].join('\n'),
        'utf8',
      );
    } else {
      fs.writeFileSync(datei, `${KOPF}\n\`\`\`perspective-records\n${ZEILEN}\n\`\`\`\n`, 'utf8');
    }
    const notiz = path.join(wurzel, 'Notiz.md');
    fs.writeFileSync(notiz, '# Notiz\n', 'utf8');
    let stand = backlinksFor(notiz, undefined, wurzel);
    for (let i = 0; i < 500 && stand.status === 'indexing'; i++) {
      await new Promise((r) => setTimeout(r, 10));
      stand = backlinksFor(notiz, undefined, wurzel);
    }
    expect(stand.status).toBe('ready');
    const satz = (id) => readRecordTable(wurzel, 'Lager').records.find((r) => r.id === id);
    return {
      wert: (id, feld) => satz(id).values.get(feld),
      entwurf: (id, texte) => entwurfAlsDatensatz(wurzel, 'Lager', id, texte).record,
    };
  }

  it('ein Kommentar hinter einem gültigen Wert verletzt die Regel nicht', async () => {
    const b = await kommentarBereich();
    expect([b.wert('r-00001', 'ort'), b.wert('r-00001', 'menge')]).toEqual(['Basel', 5]);
  });

  it('eine Pflicht-Angabe allein aus einem Kommentar ist «fehlend»', async () => {
    const b = await kommentarBereich();
    expect(b.wert('r-00002', 'ort')).toBeNull();
  });

  it('ein regelwidriger Wert bleibt «fehlend», auch mit Kommentar dahinter', async () => {
    const b = await kommentarBereich();
    expect([b.wert('r-00002', 'menge'), b.wert('r-00003', 'ort')]).toEqual([null, null]);
  });

  it('der Entwurf der Einzel-Maske rechnet am selben sichtbaren Text', async () => {
    const b = await kommentarBereich();
    expect(b.entwurf('r-00003', { Ort: 'Chur %%neu%%' }).values.get('ort')).toBe('Chur');
    expect(b.entwurf('r-00001', { Ort: '%%nur intern%%' }).values.get('ort')).toBeNull();
    expect(b.entwurf('r-00001', { Menge: '-1 %%Probe%%' }).values.get('menge')).toBeNull();
  });

  it('ein Datei-Verweis löst am sichtbaren Text auf und zeigt nie den Kommentar', async () => {
    const b = await kommentarBereich();
    expect(b.wert('r-00001', 'beleg')).toMatchObject({ kind: 'link', name: 'Notiz' });
    // Regelwidrig am sichtbaren Text: klein geschrieben.
    expect(b.wert('r-00002', 'beleg')).toBeNull();
    // Ohne Ziel ist der Wert der Text, und zwar der sichtbare.
    expect(b.wert('r-00003', 'beleg')).toBe('Nirgends');
  });

  it('auch im Entwurf der Einzel-Maske löst ein Datei-Verweis am sichtbaren Text auf', async () => {
    const b = await kommentarBereich();
    const beleg = (text) => b.entwurf('r-00002', { Beleg: text }).values.get('beleg');
    expect(beleg('Notiz %%geheim%%')).toMatchObject({ kind: 'link', name: 'Notiz' });
    expect(beleg('Nirgends %%geheim%%')).toBe('Nirgends');
  });

  it('Gegenprobe: Eine Karteikarte bleibt beim Text, wie er dasteht', async () => {
    const b = await kommentarBereich('cards');
    // `%%` ist im Kopf-Block gewöhnlicher Text und verletzt hier die Regeln.
    expect([b.wert('r-00001', 'ort'), b.wert('r-00001', 'beleg')]).toEqual(['Basel', null]);
    // Ohne Regel zeigt sich der Wert selbst: der ganze Text, nicht der sichtbare.
    expect(b.wert('r-00001', 'quelle')).toBe('Notiz %%offen%%');
    expect(b.entwurf('r-00001', { Quelle: 'Notiz %%neu%%' }).values.get('quelle')).toBe(
      'Notiz %%neu%%',
    );
    const entwurf = b.entwurf('r-00001', { Ort: 'Chur %%neu%%', Beleg: 'Notiz %%neu%%' });
    expect([entwurf.values.get('ort'), entwurf.values.get('beleg')]).toEqual([null, null]);
  });

  it('der Datensatz-Block der Lese-Ansicht liest dieselben Zeilen gleich', () => {
    const { fields } = parseTableDefinition({
      'db-table': {
        fields: [
          { name: 'Ort', required: true, check: '/^[A-Z][a-z]+$/' },
          { name: 'Menge', type: 'number', check: 'value >= 0' },
          { name: 'Beleg', type: 'link', check: '/^N[a-z]+$/' },
        ],
      },
    });
    const { records } = parseRecordBlock(ZEILEN, fields);
    expect(records.map((r) => r.cells.map((z) => z.value))).toEqual([
      ['Basel', 5, 'Notiz'],
      [null, null, null],
      [null, 7, 'Nirgends'],
    ]);
  });
});
