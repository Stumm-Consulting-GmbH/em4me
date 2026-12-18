// 4T-002552 (Epic 3E-000267, Dm der Konzept-Runde 4T-002543): Feld umbenennen
// zieht die Befehls-Zeilen einer Workflow-Datei im selben Auftrag nach wie
// Masken und Abfragen.
//
// Gemessen werden das Umschreiben aller drei Formen (Paar, `{{record:…}}`,
// `{{db:…}}`) bei zeichengleichen übrigen Zeilen, das Lesen der umgeschriebenen
// Paar-Zeile durch den Zeilen-Leser, die gleiche Zahl der Befunde der
// Workflow-Prüfung vor und nach dem Umbenennen, die Abweisung eines neuen Namens,
// der sich in einer Befehls-Zeile nicht lesen ließe, ohne eine Datei zu ändern,
// die Vorschau mit der Art `workflow` und die Gegenprobe selbst.
//
// **Echte Sperr-Verwaltung, echte Klammer, echtes Dateisystem** in
// Temp-Ordnern (Muster `db-schema-umbenennen.test.js`).
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { SCHEMA_ARTEN } from '../../src/main/database/schema-auftrag-plan.js';
import { NACHZIEHEN_CODES } from '../../src/main/database/schema-umbenennen.js';
import { workflowGegenprobe } from '../../src/main/database/verwendung-feld-workflows.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { readLine } from '../../src/shared/workflows/workflow-line-reader.js';
import { readWorkflowDocument } from '../../src/shared/workflows/workflow-document.js';
import { checkWorkflow } from '../../src/shared/workflows/workflow-check.js';

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  tmpDirs = [];
});

const KONFIG = { leseKonfig: async () => undefined };
const lies = (pfad) => fs.readFileSync(pfad, 'utf8');

const BUECHER = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title',
  '    - name: pages',
  '      type: number',
  '    - name: note',
  '  key: title',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| 204',
  '| ',
  '```',
  '',
];

const AUSLEIHEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: book',
  '    - name: pages',
  '  lastId: 0',
  '---',
  '',
];

const LANG = [
  '---',
  'db-query:',
  '---',
  '',
  '```perspective-query',
  'TABLE RECORDS title FROM "Library"',
  '```',
  '',
];

const PFLEGE = [
  '---',
  'workflow: true',
  'name: Pflege',
  '---',
  '',
  'Freitext: pages bleibt.',
  '',
  '```workflow',
  '# pages="1" bleibt im Kommentar',
  'db-update "Library" "Solaris" pages="230" note="pages"',
  'db-update "Loans" "r-00001" pages="1"',
  'notify "{{db:Library:Solaris:pages}} und \\{{db:Library:Solaris:pages}}"',
  'db-for-each "Lange Bücher.md"',
  '  notify "{{record:pages}} {{record:id}}"',
  'end',
  '```',
  '',
];

const PFLEGE_NACHHER = PFLEGE.map((z) =>
  z
    .replace('"Solaris" pages="230"', '"Solaris" pageCount="230"')
    .replace('"{{db:Library:Solaris:pages}} und', '"{{db:Library:Solaris:pageCount}} und')
    .replace('{{record:pages}} {{record:id}}', '{{record:pageCount}} {{record:id}}'),
);

function buecherBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-workflow-'));
  tmpDirs.push(wurzel);
  const dateien = new Map();
  const lege = (rel, zeilen, marke = null) => {
    const pfad = path.join(wurzel, rel);
    fs.mkdirSync(path.dirname(pfad), { recursive: true });
    fs.writeFileSync(pfad, zeilen.join('\n'), 'utf8');
    dateien.set(pfad, marke);
    return pfad;
  };
  const p = {
    buecher: lege('Library.md', BUECHER, 'table'),
    ausleihen: lege('Loans.md', AUSLEIHEN, 'table'),
    lang: lege('Lange Bücher.md', LANG, 'query'),
    pflege: lege('Workflows/Pflege.md', PFLEGE),
  };
  return { wurzel, dateien, p };
}

function sichtAus(dateien) {
  const marken = new Map([...dateien].filter(([, m]) => m).map(([p, m]) => [p, [m]]));
  return { files: new Map([...dateien.keys()].map((p) => [p, {}])), dbKindsPerFile: marken };
}

function auftrag(b) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  const klammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => klammer.laeuft(v),
  });
  return erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer,
    wiederanlauf,
    erweiterungAktiv: () => true,
    rechteFuer: async () => ({ status: 'ready', rolle: null, rechte: {} }),
    ungespeichert: () => false,
    tabellenSicht: () => ({ status: 'ready', sicht: sichtAus(b.dateien) }),
    jetzt: () => '2026-11-07T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
  });
}

const umbenennen = (name, neuerName) => ({ art: SCHEMA_ARTEN.umbenennen, name, neuerName });
const alleTexte = (b) => new Map([...b.dateien.keys()].map((p) => [p, lies(p)]));
const befunde = (text) =>
  checkWorkflow(readWorkflowDocument(text)).findings.map((f) => [f.code, f.line]);

describe('Feld umbenennen: Workflow-Dateien nachziehen (4T-002552, AK1 bis AK3)', () => {
  it('AK2 schreibt Paar, {{record:…}} und {{db:…}} um; alle übrigen Zeilen bleiben zeichengleich', async () => {
    const b = buecherBereich();
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(lies(b.p.pflege)).toBe(PFLEGE_NACHHER.join('\n'));
    expect(PFLEGE_NACHHER.filter((z, i) => z !== PFLEGE[i])).toHaveLength(3);
    expect(lies(b.p.ausleihen)).toBe(AUSLEIHEN.join('\n'));
  });

  it('AK3 liest der Zeilen-Leser die umgeschriebene Paar-Zeile als denselben Befehl mit dem neuen Feld', async () => {
    const b = buecherBereich();
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    const zeile = lies(b.p.pflege)
      .split('\n')
      .find((z) => z.startsWith('db-update "Library"'));
    const gelesen = readLine(zeile);
    expect(gelesen.ok).toBe(true);
    expect(gelesen.statement.keyword).toBe('db-update');
    expect(gelesen.statement.tokens.map((t) => [t.type, t.key || null, t.value])).toEqual([
      ['string', null, 'Library'],
      ['string', null, 'Solaris'],
      ['pair', 'pageCount', '230'],
      ['pair', 'note', 'pages'],
    ]);
  });

  // Seit dem Release 1.160.0 kennt die Workflow-Prüfung die Befehle der
  // Datenbank; die Datei «Pflege» ist seither ohne Befund, und der Vergleich
  // hätte keinen Gegenstand mehr. Die Datei dieses Falls trägt deshalb eine
  // Zeile mit einem unbekannten Befehl. Sie nennt das Feld nur als Text und
  // bleibt vom Umbenennen unberührt.
  it('AK3 meldet die Prüfung der Workflow-Datei nach dem Umbenennen dieselben Befunde wie vorher', async () => {
    const mitBefund = (zeilen) => {
      const ende = zeilen.lastIndexOf('```');
      return [...zeilen.slice(0, ende), 'kein-befehl "pages"', ...zeilen.slice(ende)];
    };
    const b = buecherBereich();
    fs.writeFileSync(b.p.pflege, mitBefund(PFLEGE).join('\n'), 'utf8');
    const vorher = befunde(lies(b.p.pflege));
    expect(vorher.map(([code]) => code)).toEqual(['unknownCommand']);
    await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(lies(b.p.pflege)).toBe(mitBefund(PFLEGE_NACHHER).join('\n'));
    expect(befunde(lies(b.p.pflege))).toEqual(vorher);
  });

  it('AK1 nennt die Workflow-Datei in der Vorschau mit der Art workflow und schreibt nichts', async () => {
    const b = buecherBereich();
    const vorher = alleTexte(b);
    const antwort = await auftrag(b).vorschau(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', 'pageCount'),
    });
    expect(antwort.ok, JSON.stringify(antwort)).toBe(true);
    const datei = path.join('Workflows', 'Pflege.md');
    expect(
      antwort.fundstellen.filter((s) => s.datei === datei).map((s) => [s.art, s.zeile, s.text]),
    ).toEqual([
      ['workflow', 10, 'db-update "Library" "Solaris" pages="230" note="pages"'],
      ['workflow', 12, 'notify "{{db:Library:Solaris:pages}} und \\{{db:Library:Solaris:pages}}"'],
      ['workflow', 14, 'notify "{{record:pages}} {{record:id}}"'],
    ]);
    expect(antwort.dateien).toContain(datei);
    expect(alleTexte(b)).toEqual(vorher);
  });

  it.each([
    ['ein Leerzeichen in der Form Paar', 'page count'],
    ['ein Doppelpunkt in der Form db', 'page:count'],
  ])('weist einen neuen Namen mit %s ab und ändert keine Datei', async (_f, neu) => {
    const b = buecherBereich();
    const vorher = alleTexte(b);
    const ergebnis = await auftrag(b).fuehreAus(b.wurzel, {
      tabelle: 'Library.md',
      schritt: umbenennen('pages', neu),
    });
    expect(ergebnis).toMatchObject({ ok: false, code: NACHZIEHEN_CODES.workflow, feld: neu });
    expect(alleTexte(b)).toEqual(vorher);
  });
});

describe('Gegenprobe einer umgeschriebenen Workflow-Datei (4T-002552)', () => {
  const vorher = PFLEGE.join('\n');
  const zeilen = [10, 12, 14];

  it('besteht bei genau den neuen Namen an den Feld-Stellen', () => {
    expect(
      workflowGegenprobe(vorher, PFLEGE_NACHHER.join('\n'), 'pages', 'pageCount', zeilen),
    ).toBe(true);
  });

  it.each([
    ['ein geänderter Wert', (z) => z.replace('pages="230"', 'pageCount="231"')],
    ['ein geänderter Befehl', (z) => z.replace('db-update "Library"', 'db-create "Library"')],
    ['ein zerbrochenes Paar', (z) => z.replace('pages="230"', 'page count="230"')],
    [
      'ein anderes Segment',
      (z) => z.replace('{{db:Library:Solaris:pages}}', '{{db:Library:X:pageCount}}'),
    ],
    ['ein zusätzlicher Baustein', (z) => z.replace('{{record:id}}"', '{{record:id}}" x')],
  ])('schlägt fehl bei %s', (_f, aendere) => {
    const nachher = PFLEGE.map((z, i) => (zeilen.includes(i + 1) ? aendere(z) : z)).join('\n');
    expect(workflowGegenprobe(vorher, nachher, 'pages', 'pageCount', zeilen)).toBe(false);
  });
});
