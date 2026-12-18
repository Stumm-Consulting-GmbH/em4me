// 4T-002552 (Epic 3E-000267, Dm der Konzept-Runde 4T-002543): Der
// Verwendungsnachweis auf Feld-Ebene in Workflow-Dateien, am echten Modul und am
// echten Dateisystem im Temp-Ordner (Muster `db-verwendung-feld.test.js`).
//
// Gemessen werden die drei Formen einer Fundstelle (Paar eines Datensatz-Befehls,
// `{{record:…}}` in einer Schleife über die Tabelle, `{{db:…}}`) mit Zeile,
// Spalte, Länge und geschriebenem Text, und was nicht genannt wird: eine Zeile
// mit anderer Tabelle, ein gleichlautendes Wort im Freitext und in einem
// Text-Argument, ein Feld gleichen Namens einer anderen Tabelle über die
// Schleife einer fremden Abfrage, ein maskierter Platzhalter, die eigenen
// Angaben `{{record:id}}`, `{{record:table}}`, `{{record:file}}`, eine
// Kommentar-Zeile, eine Datei ohne `workflow: true` und ein mehrdeutiger
// Tabellen-Name.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ARTEN, verwendungDesFeldes } from '../../src/main/database/verwendung-feld.js';
import {
  tabelleDerAngabe,
  workflowGegenprobe,
  workflowNameLesbar,
} from '../../src/main/database/verwendung-feld-workflows.js';
import { analyzeTemplate } from '../../src/shared/template-engine.js';
import { readLine } from '../../src/shared/workflows/workflow-line-reader.js';

let tmpDirs = [];

afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

const tabelle = (felder) => [
  '---',
  'db-table:',
  '  fields:',
  ...felder.map((f) => `    - name: ${f}`),
  '  lastId: 0',
  '---',
  '',
];

const abfrage = (zeile) => [
  '---',
  'db-query:',
  '---',
  '',
  '```perspective-query',
  zeile,
  '```',
  '',
];

const PFLEGE = [
  '---',
  'workflow: true',
  'name: Pflege',
  '---',
  '',
  '# Pflege',
  '',
  'Freitext nennt pages und db-update "Library" "Solaris" pages="1".',
  '',
  '```workflow',
  '# db-update "Library" "Solaris" pages="1"',
  'db-update "Library" "Solaris" pages="230" note="pages"',
  'db-create "library" title="Neu" pages="{{db:Library:Solaris:pages}}" as "neu"',
  'db-update "Loans" "r-00001" pages="3" note="{{db:Loans:r-00001:pages}}"',
  'notify "Seiten: {{db:Library:Solaris:Pages}} \\{{db:Library:Solaris:pages}}"',
  'db-for-each "Lange Bücher.md"',
  '  notify "{{record:pages}} {{record:id}} {{record:table}} {{record:file}}"',
  '  if-exists "x.md"',
  '    notify "{{record: pages }}"',
  '  end',
  '  notify "\\{{record:pages}}"',
  'end',
  'db-for-each "Ausleihen.md"',
  '  notify "{{record:pages}}"',
  'end',
  'notify "{{record:pages}}"',
  'db-delete "Library" "pages"',
  '```',
  '',
];

const OHNE_KENNZEICHEN = [
  '---',
  'workflow: false',
  '---',
  '',
  '```workflow',
  'db-update "Library" "Solaris" pages="230"',
  '```',
  '',
];

const ZWEI_BLOECKE = [
  '---',
  'workflow: true',
  '---',
  '',
  '```workflow',
  'db-update "Library" "Solaris" pages="1"',
  '```',
  '',
  '```workflow',
  'db-update "Library" "Erdsee" pages="2"',
  '```',
  '',
];

const MEHRDEUTIG = [
  '---',
  'workflow: true',
  '---',
  '',
  '```workflow',
  'db-update "Archiv" "x" pages="1" note="{{db:Archiv:x:pages}}"',
  'db-update "Library" "Solaris" pages="2"',
  '```',
  '',
];

// 4T-002855: Randfälle, in denen die frühere Nachbildung der Lese-Regel von der
// Vorlagen-Engine abwich (die ersten drei), dazu ein maskiertes
// Anführungszeichen vor dem Platzhalter, Leerraum mit Großschreibung,
// verschachtelte Klammern und ein maskiertes Anführungszeichen in einem
// Paar-Wert.
const RAND = [
  '---',
  'workflow: true',
  '---',
  '',
  '```workflow',
  'notify "{{db:Library:Solaris:pages}} {{unbekannt}}"',
  'notify "{{db:Library:Solaris:pages}} {{db:Library:Solaris"',
  'notify "{{db:Library::pages}}"',
  'notify "Sag \\"hi\\" {{db:Library:Solaris:pages}}"',
  'notify "{{ DB : Library : Solaris : pages }}"',
  'notify "{{db:Library:Sol{{aris:pages}}"',
  'db-update "Loans" "x" note="\\"x\\" {{db:Library:Solaris:pages}}"',
  '```',
  '',
];

function bestand() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-verwendung-workflow-'));
  tmpDirs.push(wurzel);
  const dateien = {};
  const marken = new Map();
  const lege = (schluessel, rel, zeilen, marke) => {
    const pfad = path.join(wurzel, rel);
    fs.mkdirSync(path.dirname(pfad), { recursive: true });
    fs.writeFileSync(pfad, zeilen.join('\n'), 'utf8');
    dateien[schluessel] = pfad;
    if (marke) marken.set(pfad, [marke]);
  };
  lege('buecher', 'Library.md', tabelle(['title', 'pages', 'note']), 'table');
  lege('ausleihen', 'Loans.md', tabelle(['book', 'pages', 'note']), 'table');
  lege('archivA', 'A/Archiv.md', tabelle(['pages', 'note']), 'table');
  lege('archivB', 'B/Archiv.md', tabelle(['pages']), 'table');
  lege('lang', 'Lange Bücher.md', abfrage('TABLE RECORDS title FROM "Library"'), 'query');
  lege('ausleihAbfrage', 'Ausleihen.md', abfrage('TABLE RECORDS book FROM "Loans"'), 'query');
  lege('pflege', 'Workflows/Pflege.md', PFLEGE);
  lege('ohne', 'Workflows/Ohne.md', OHNE_KENNZEICHEN);
  lege('zwei', 'Workflows/Zwei.md', ZWEI_BLOECKE);
  lege('mehrdeutig', 'Workflows/Mehrdeutig.md', MEHRDEUTIG);
  lege('rand', 'Workflows/Rand.md', RAND);
  const files = new Map(Object.values(dateien).map((p) => [p, {}]));
  return { wurzel, dateien, sicht: { files, dbKindsPerFile: marken } };
}

async function nachweis(b, tabelleAngabe, feld) {
  return verwendungDesFeldes({
    fsp: fs.promises,
    wurzel: b.wurzel,
    sicht: b.sicht,
    tabelle: tabelleAngabe,
    feld,
  });
}

function workflowStellen(antwort, pfad) {
  return antwort.fundstellen
    .filter((s) => s.art === 'workflow' && (!pfad || s.pfad === pfad))
    .map(({ zeile, spalte, laenge, geschrieben, form, befehl }) => ({
      zeile,
      spalte,
      laenge,
      geschrieben,
      form,
      befehl,
    }));
}

// Zeile (ab 1) der Zeile, die `teil` enthält, und Spalte (ab 1) des n-ten
// Vorkommens von `wort` darin.
function lage(zeilen, teil, wort, n = 0) {
  const index = zeilen.findIndex((z) => z.includes(teil));
  let spalte = -1;
  for (let i = 0; i <= n; i += 1) spalte = zeilen[index].indexOf(wort, spalte + 1);
  return { zeile: index + 1, spalte: spalte + 1 };
}

describe('Verwendungsnachweis je Feld: Workflow-Dateien (4T-002552, AK1, AK2)', () => {
  it('führt die Art workflow am Ende der Arten', () => {
    expect(ARTEN[ARTEN.length - 1]).toBe('workflow');
  });

  it('AK1 nennt die drei Formen mit Zeile, Spalte, Länge, Text, Form und Befehl', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'Library', 'pages');
    expect(antwort.status).toBe('ready');
    expect(workflowStellen(antwort, b.dateien.pflege)).toEqual([
      {
        ...lage(PFLEGE, 'pages="230"', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'paar',
        befehl: 'db-update',
      },
      {
        ...lage(PFLEGE, 'db-create "library"', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'paar',
        befehl: 'db-create',
      },
      {
        ...lage(PFLEGE, 'db-create "library"', 'pages', 1),
        laenge: 5,
        geschrieben: 'pages',
        form: 'db',
        befehl: 'db-create',
      },
      {
        ...lage(PFLEGE, 'notify "Seiten:', 'Pages'),
        laenge: 5,
        geschrieben: 'Pages',
        form: 'db',
        befehl: 'notify',
      },
      {
        ...lage(PFLEGE, '{{record:pages}} {{record:id}}', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'record',
        befehl: 'notify',
      },
      {
        ...lage(PFLEGE, '{{record: pages }}', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'record',
        befehl: 'notify',
      },
    ]);
  });

  it('AK2 nennt keine andere Tabelle, keinen Freitext, kein Text-Argument, keine fremde Schleife', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'Library', 'pages');
    const zeilen = new Set(workflowStellen(antwort, b.dateien.pflege).map((s) => s.zeile));
    const nie = [
      'Freitext nennt pages',
      '# db-update',
      'db-update "Loans"',
      '  notify "\\{{record:pages}}"',
      'notify "{{record:pages}}"',
      'db-delete',
    ];
    for (const teil of nie) {
      const nr = PFLEGE.findIndex((z) => z.startsWith(teil)) + 1;
      expect(nr, teil).toBeGreaterThan(0);
      expect(zeilen.has(nr), teil).toBe(false);
    }
    // Die Schleife über «Ausleihen» liest Datensätze der Tabelle «Loans».
    const fremd = PFLEGE.findIndex((z) => z === '  notify "{{record:pages}}"') + 1;
    expect(zeilen.has(fremd)).toBe(false);
    // Das gleichlautende Wort im Text-Argument `note="pages"` ist kein Feld.
    const paarZeile = lage(PFLEGE, 'pages="230"', 'pages').zeile;
    expect(
      workflowStellen(antwort, b.dateien.pflege).filter((s) => s.zeile === paarZeile),
    ).toHaveLength(1);
  });

  it('AK2 nennt für das gleichnamige Feld der anderen Tabelle allein deren Stellen', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'Loans', 'pages');
    expect(workflowStellen(antwort, b.dateien.pflege)).toEqual([
      {
        ...lage(PFLEGE, 'db-update "Loans"', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'paar',
        befehl: 'db-update',
      },
      {
        ...lage(PFLEGE, 'db-update "Loans"', 'pages', 1),
        laenge: 5,
        geschrieben: 'pages',
        form: 'db',
        befehl: 'db-update',
      },
      {
        ...lage(PFLEGE, '  notify "{{record:pages}}"', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'record',
        befehl: 'notify',
      },
    ]);
  });

  it('liest eine Datei ohne workflow: true nicht und jeden Block einer Datei mit zwei Blöcken', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'Library', 'pages');
    expect(workflowStellen(antwort, b.dateien.ohne)).toEqual([]);
    expect(workflowStellen(antwort, b.dateien.zwei).map((s) => s.zeile)).toEqual([6, 10]);
  });

  it('nennt keine Zeile, deren Tabellen-Name in der Sicht mehrdeutig ist', async () => {
    const b = bestand();
    const archiv = await nachweis(b, b.dateien.archivA, 'pages');
    expect(archiv.status).toBe('ready');
    expect(workflowStellen(archiv, b.dateien.mehrdeutig)).toEqual([]);
    expect(tabelleDerAngabe({ wurzel: b.wurzel, sicht: b.sicht }, 'Archiv')).toBeNull();
    // Gegenprobe: der eindeutige Name derselben Datei wird gefunden.
    const buecher = await nachweis(b, 'Library', 'pages');
    expect(workflowStellen(buecher, b.dateien.mehrdeutig).map((s) => s.zeile)).toEqual([7]);
    expect(tabelleDerAngabe({ wurzel: b.wurzel, sicht: b.sicht }, 'LIBRARY')).toBe(
      b.dateien.buecher,
    );
  });

  it('4T-002855 findet je Randfall, was die Vorlagen-Engine ausführt', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'Library', 'pages');
    const stellen = workflowStellen(antwort, b.dateien.rand);
    const befehle = RAND.map((z, i) => [z, i + 1]).filter(([z]) => z.startsWith('notify'));
    for (const [zeile, nr] of befehle) {
      const engine = analyzeTemplate(readLine(zeile).statement.tokens[0].value).ok;
      expect(
        stellen.some((s) => s.zeile === nr),
        zeile,
      ).toBe(engine);
    }
    expect(stellen).toEqual([
      {
        ...lage(RAND, 'Sag', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'db',
        befehl: 'notify',
      },
      {
        ...lage(RAND, '{{ DB', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'db',
        befehl: 'notify',
      },
      {
        ...lage(RAND, 'Sol{{aris', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'db',
        befehl: 'notify',
      },
      {
        ...lage(RAND, 'db-update "Loans"', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        form: 'db',
        befehl: 'db-update',
      },
    ]);
  });

  it('4T-002855 schreibt an der gefundenen Lage hinter einem maskierten Anführungszeichen um', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'Library', 'pages');
    const stellen = workflowStellen(antwort, b.dateien.rand).filter((s) =>
      RAND[s.zeile - 1].includes('\\"'),
    );
    expect(stellen.map((s) => s.zeile)).toEqual([
      lage(RAND, 'Sag', 'pages').zeile,
      lage(RAND, 'db-update "Loans"', 'pages').zeile,
    ]);
    const nachher = RAND.map((z, i) => {
      const s = stellen.find((st) => st.zeile === i + 1);
      return s ? `${z.slice(0, s.spalte - 1)}seiten${z.slice(s.spalte - 1 + s.laenge)}` : z;
    });
    expect(
      workflowGegenprobe(
        RAND.join('\n'),
        nachher.join('\n'),
        'pages',
        'seiten',
        stellen.map((s) => s.zeile),
      ),
    ).toBe(true);
  });

  it('4T-002855 nennt einen Feld-Namen mit Anführungszeichen in der Lesart der Engine', async () => {
    const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-verwendung-workflow-'));
    tmpDirs.push(wurzel);
    const kopf = path.join(wurzel, 'Library.md');
    const wf = path.join(wurzel, 'Workflows', 'Zitat.md');
    fs.mkdirSync(path.dirname(wf), { recursive: true });
    fs.writeFileSync(kopf, tabelle(['title', 'pa"ges']).join('\n'), 'utf8');
    const zeilen = [
      '---',
      'workflow: true',
      '---',
      '',
      '```workflow',
      'notify "{{db:Library:Solaris:pa\\"ges}}"',
      '```',
      '',
    ];
    fs.writeFileSync(wf, zeilen.join('\n'), 'utf8');
    const b = {
      wurzel,
      sicht: {
        files: new Map([
          [kopf, {}],
          [wf, {}],
        ]),
        dbKindsPerFile: new Map([[kopf, ['table']]]),
      },
    };
    const antwort = await nachweis(b, 'Library', 'pa"ges');
    expect(workflowStellen(antwort, wf)).toEqual([
      {
        ...lage(zeilen, 'notify', 'pa'),
        laenge: 7,
        geschrieben: 'pa\\"ges',
        form: 'db',
        befehl: 'notify',
      },
    ]);
  });
});

describe('Lesbarkeit des neuen Namens in Workflow-Zeilen (4T-002552)', () => {
  it.each([
    ['pageCount', 'paar', true],
    ['page_count', 'paar', true],
    ['page count', 'paar', false],
    ['page"count', 'paar', false],
    ['page=count', 'paar', false],
    ['„seiten', 'paar', false],
    ['pageCount', 'db', true],
    ['page count', 'db', true],
    ['page:count', 'db', false],
    ['pageCount', 'record', true],
    ['page:count', 'record', false],
    ['id', 'record', false],
    ['', 'paar', false],
  ])('%s in der Form %s ist lesbar: %s', (neu, form, erwartet) => {
    expect(workflowNameLesbar(neu, form)).toBe(erwartet);
  });
});
