// 4T-002533 (Epic 3E-000267, F5 A, S5, O2, O11): Der Verwendungsnachweis auf
// Feld-Ebene, am echten Modul und am echten Dateisystem im Temp-Ordner (Muster
// `db-verwendungsnachweis.test.js`).
//
// Gemessen werden je Art der Fundstelle ein Fall, die Ausdrücke in `value` und
// `when`, der Verweis-Pfad aus einer anderen Tabelle, die Rollen in Hülle und
// Darstellung, was nicht genannt wird (`this.<Name>`, gleichnamiges Feld einer
// anderen Tabelle, freier Text, Abfrage außerhalb der Datensatz-Ebene,
// zitierter Block), die Schreibung, das Schlüssel-Feld mit den Verweis-Spalten,
// der Aufruf gegen eine geänderte Definition und die Probe, dass Umschreiben
// allein an den gelieferten Stellen jede Nennung trifft und nichts sonst. Seit
// Schritt 5 (O12, O13, Entscheidung des Product Owners vom 2026-11-04) dazu
// `this.<Name>` in einer Sicht einer Kartei-Tabelle und die Abfrage der
// Datei-Ebene über den Kartei-Ordner als mögliche Fundstelle.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { verwendungDesFeldes } from '../../src/main/database/verwendung-feld.js';
import { maskenPlatzhalter } from '../../src/shared/database/feld-stellen.js';
import { zerlegeMaskenKoerper } from '../../src/shared/database/form-body.js';
import { LAGEN } from '../../src/main/database/record-auftrag-pruefung.js';

// --- Aufbau ------------------------------------------------------------------------------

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

const BUECHER = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title',
  '    - name: author',
  '    - name: pages',
  '      type: number',
  '      check: value > 0',
  '    - name: onLoan',
  '      type: boolean',
  '      editable: pages > 0',
  '    - name: note',
  '    - name: vorgaenger',
  '      type: record',
  '      options:',
  '        table: Library',
  '  key: title',
  '  display: title',
  '  checks:',
  '    - pages < 5000',
  `    - rule: 'Pages > 0 AND title != ""'`,
  '      message: Seiten und Titel',
  '  editable: pages > 1',
  '  lastId: 0',
  '---',
  '',
];

const AUSLEIHEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: book',
  '      type: record',
  '      options:',
  '        table: Library',
  '    - name: note',
  '  lastId: 0',
  '---',
  '',
];

const MASKE = [
  '---',
  'db-form:',
  '  table: Library',
  '---',
  '',
  '**Titel:** {{field:title}}',
  '',
  '**Seiten:** {{field:Pages}}',
  '',
  'Lesezeit: {{value:pages / 40}} Tage, Notiz {{field:note}}',
  '',
  '{{when:pages > 500 AND onloan}}',
  'Ein langes Buch.',
  '{{end}}',
  '',
  'Freier Text nennt pages und title, \\{{field:pages}} ist maskiert.',
  'Mitten im Satz {{when:pages > 1}} ist kein Marker.',
  '',
  '{{list:Loans List BY book}}',
  '',
];

const AUSLEIH_MASKE = [
  '---',
  'db-form:',
  '  table: Loans',
  '---',
  '',
  'Buch: {{value:book.title}}',
  '',
  'Notiz: {{field:note}}',
  '',
];

const LISTE = [
  '---',
  'db-query:',
  '  editable: true',
  '---',
  '',
  '```perspective-query',
  'TABLE RECORDS book, book.pages, note',
  'FROM "Loans"',
  '```',
  '',
];

const ABFRAGE = [
  '---',
  'db-query:',
  'pages: 500',
  '---',
  '',
  'Die Bücher mit mehr als `pages` Seiten.',
  '',
  '```perspective-query',
  'TABLE RECORDS author, pages',
  'FROM "Library"',
  'WHERE pages > this.pages',
  'SORT pages DESC',
  '```',
  '',
];

const NOTIZ = [
  '# Notiz',
  '',
  'Hier steht pages als freier Text.',
  '',
  '```perspective-query',
  'LIST RECORDS FROM "Loans" WHERE book.pages > 100',
  '```',
  '',
  '```perspective-query',
  'LIST FROM "Library" WHERE pages > 3',
  '```',
  '',
  '```perspective-query',
  'TABLE RECORDS note AS "pages" FROM "Library" WHERE note = "pages" SORT lower(note)',
  '```',
  '',
  '````markdown',
  '```perspective-query',
  'LIST RECORDS FROM "Library" WHERE pages > 3',
  '```',
  '````',
  '',
  '```perspective-query',
  'LIST RECORDS FROM descendants([[Library#^r-00001]], vorgaenger)',
  '```',
  '',
  '```perspective-query',
  'LIST RECORDS title FROM "Library" DISPLAY tree BY Vorgaenger',
  '```',
  '',
];

function bestand() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-verwendung-feld-'));
  tmpDirs.push(wurzel);
  const dateien = {};
  const lege = (schluessel, name, zeilen) => {
    dateien[schluessel] = path.join(wurzel, name);
    fs.writeFileSync(dateien[schluessel], zeilen.join('\n'), 'utf8');
  };
  lege('buecher', 'Library.md', BUECHER);
  lege('ausleihen', 'Loans.md', AUSLEIHEN);
  lege('maske', 'Library Form.md', MASKE);
  lege('ausleihMaske', 'Loans Form.md', AUSLEIH_MASKE);
  lege('liste', 'Loans List.md', LISTE);
  lege('abfrage', 'Long Books.md', ABFRAGE);
  lege('notiz', 'Notiz.md', NOTIZ);
  const marken = new Map([
    [dateien.buecher, ['table']],
    [dateien.ausleihen, ['table']],
    [dateien.maske, ['form']],
    [dateien.ausleihMaske, ['form']],
    [dateien.liste, ['query']],
    [dateien.abfrage, ['query']],
  ]);
  const files = new Map(Object.values(dateien).map((p) => [p, {}]));
  return { wurzel, dateien, sicht: { files, dbKindsPerFile: marken } };
}

async function nachweis(b, feld, extra = {}) {
  return verwendungDesFeldes({
    fsp: fs.promises,
    wurzel: b.wurzel,
    sicht: b.sicht,
    tabelle: 'Library',
    feld,
    ...extra,
  });
}

// Zeile (ab 1) der ersten Zeile, die `teil` enthält, und Spalte (ab 1) des
// n-ten Vorkommens von `wort` darin.
function lage(zeilen, teil, wort, n = 0) {
  const index = zeilen.findIndex((z) => z.includes(teil));
  let spalte = -1;
  for (let i = 0; i <= n; i += 1) spalte = zeilen[index].indexOf(wort, spalte + 1);
  return { zeile: index + 1, spalte: spalte + 1 };
}

function inDatei(antwort, pfad) {
  return antwort.fundstellen
    .filter((s) => s.pfad === pfad)
    .map(({ art, zeile, spalte, laenge, geschrieben, platzhalter, rolle }) => ({
      art,
      zeile,
      spalte,
      laenge,
      geschrieben,
      ...(platzhalter ? { platzhalter } : {}),
      ...(rolle ? { rolle } : {}),
    }));
}

// --- Je Art der Fundstelle ----------------------------------------------------------------

describe('Verwendungsnachweis je Feld: Masken (AK2, AK4)', () => {
  it('nennt Feld-, Wert- und Bereichs-Platzhalter mit ihrer Stelle, in jeder Schreibung', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'pages');
    expect(antwort.status).toBe('ready');
    expect(inDatei(antwort, b.dateien.maske)).toEqual([
      {
        art: 'maske',
        ...lage(MASKE, '{{field:Pages}}', 'Pages'),
        laenge: 5,
        geschrieben: 'Pages',
        platzhalter: 'field',
      },
      {
        art: 'maske',
        ...lage(MASKE, 'value:pages', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        platzhalter: 'value',
      },
      {
        art: 'maske',
        ...lage(MASKE, 'when:pages > 500', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        platzhalter: 'when',
      },
    ]);
  });

  it('nennt das Feld hinter BY eines Positions-Bereichs bei der Tabelle der Positionen', async () => {
    const b = bestand();
    const antwort = await verwendungDesFeldes({
      fsp: fs.promises,
      wurzel: b.wurzel,
      sicht: b.sicht,
      tabelle: 'Loans',
      feld: 'BOOK',
    });
    const maske = inDatei(antwort, b.dateien.maske);
    expect(maske).toEqual([
      {
        art: 'maske',
        ...lage(MASKE, '{{list:', 'book'),
        laenge: 4,
        geschrieben: 'book',
        platzhalter: 'list',
      },
    ]);
  });

  it('liest den Masken-Körper wie die Zerlegung der Maske', () => {
    const koerper = MASKE.slice(5).join('\n') + '\n{{field:offen\n}}\n{{value:}}\n';
    const felder = [{ name: 'title' }, { name: 'pages' }, { name: 'note' }, { name: 'onLoan' }];
    const zerlegt = [];
    const sammle = (liste) => {
      for (const s of liste) {
        if (s.art === 'feld') zerlegt.push(`field:${s.name.toLowerCase()}`);
        if (s.art === 'wert') zerlegt.push(`value:${s.ausdruck}`);
        if (s.art === 'bereich') zerlegt.push(`when:${s.bedingung}`);
        if (s.art === 'liste') zerlegt.push(`list:${s.datei}`);
        if (s.kinder) sammle(s.kinder);
      }
    };
    sammle(zerlegeMaskenKoerper(koerper, felder).segmente);
    const gelesen = maskenPlatzhalter(koerper).map((p) =>
      p.platzhalter === 'field'
        ? `field:${p.name.toLowerCase()}`
        : p.platzhalter === 'list'
          ? `list:${p.datei}`
          : `${p.platzhalter}:${p.ausdruck}`,
    );
    expect(gelesen).toEqual(zerlegt);
  });
});

describe('Verwendungsnachweis je Feld: Abfragen (AK2, AK4, O11)', () => {
  it('nennt jede Stelle einer Abfrage-Datei, aber nicht this.<Name> und nicht freien Text', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'pages');
    expect(inDatei(antwort, b.dateien.abfrage)).toEqual([
      {
        art: 'abfrage',
        ...lage(ABFRAGE, 'TABLE RECORDS', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        rolle: 'ausdruck',
      },
      {
        art: 'abfrage',
        ...lage(ABFRAGE, 'WHERE', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        rolle: 'ausdruck',
      },
      {
        art: 'abfrage',
        ...lage(ABFRAGE, 'SORT', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        rolle: 'ausdruck',
      },
    ]);
  });

  it('nennt eine Listen-Maske als solche, mit dem Feld über den Verweis-Pfad', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'pages');
    expect(inDatei(antwort, b.dateien.liste)).toEqual([
      {
        art: 'listenmaske',
        ...lage(LISTE, 'TABLE', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        rolle: 'ausdruck',
      },
    ]);
  });

  it('nennt Abfrage-Blöcke in gewöhnlichen Dokumenten, nicht aber Datei-Ebene und zitierten Block', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'pages');
    expect(inDatei(antwort, b.dateien.notiz)).toEqual([
      {
        art: 'abfrageBlock',
        ...lage(NOTIZ, 'book.pages', 'pages'),
        laenge: 5,
        geschrieben: 'pages',
        rolle: 'ausdruck',
      },
    ]);
  });

  it('nennt das Verweis-Feld einer Hülle und der Darstellung', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'VORGAENGER');
    expect(inDatei(antwort, b.dateien.notiz)).toEqual([
      {
        art: 'abfrageBlock',
        ...lage(NOTIZ, 'descendants', 'vorgaenger'),
        laenge: 10,
        geschrieben: 'vorgaenger',
        rolle: 'huelle',
      },
      {
        art: 'abfrageBlock',
        ...lage(NOTIZ, 'DISPLAY', 'Vorgaenger'),
        laenge: 10,
        geschrieben: 'Vorgaenger',
        rolle: 'darstellung',
      },
    ]);
  });
});

describe('Verwendungsnachweis je Feld: Verweis-Pfad und gleichnamiges Feld (AK2, AK4)', () => {
  it('nennt das Feld über einen Verweis-Pfad aus einer anderen Tabelle, nur das Segment', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'title');
    expect(inDatei(antwort, b.dateien.ausleihMaske)).toEqual([
      {
        art: 'maske',
        ...lage(AUSLEIH_MASKE, 'book.title', 'title'),
        laenge: 5,
        geschrieben: 'title',
        platzhalter: 'value',
      },
    ]);
  });

  it('nennt das gleichnamige Feld einer anderen Tabelle nicht', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'note');
    const pfade = new Set(antwort.fundstellen.map((s) => s.pfad));
    expect(pfade).toEqual(new Set([b.dateien.maske, b.dateien.notiz]));
    expect(inDatei(antwort, b.dateien.notiz).map((s) => s.geschrieben)).toEqual([
      'note',
      'note',
      'note',
    ]);
    const fremd = await verwendungDesFeldes({
      fsp: fs.promises,
      wurzel: b.wurzel,
      sicht: b.sicht,
      tabelle: 'Loans',
      feld: 'note',
    });
    expect(new Set(fremd.fundstellen.map((s) => s.pfad))).toEqual(
      new Set([b.dateien.ausleihMaske, b.dateien.liste]),
    );
  });
});

describe('Verwendungsnachweis je Feld: eigene Definition und Schlüssel (AK2, AK3, S5)', () => {
  it('nennt Schlüssel, Anzeige-Form, Regeln und Bearbeitbarkeit samt Lage im Regel-Text', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'pages');
    const definition = antwort.fundstellen.filter((s) => s.art === 'definition');
    expect(definition).toEqual([
      { art: 'definition', pfad: b.dateien.buecher, angabe: 'check', feld: 'pages' },
      {
        art: 'definition',
        angabe: 'fieldEditable',
        pfad: b.dateien.buecher,
        feld: 'onLoan',
        spalte: 1,
        laenge: 5,
        geschrieben: 'pages',
      },
      {
        art: 'definition',
        angabe: 'checks',
        pfad: b.dateien.buecher,
        index: 0,
        spalte: 1,
        laenge: 5,
        geschrieben: 'pages',
      },
      {
        art: 'definition',
        angabe: 'checks',
        pfad: b.dateien.buecher,
        index: 1,
        spalte: 1,
        laenge: 5,
        geschrieben: 'Pages',
      },
      {
        art: 'definition',
        angabe: 'editable',
        pfad: b.dateien.buecher,
        spalte: 1,
        laenge: 5,
        geschrieben: 'pages',
      },
    ]);
    const titel = await nachweis(b, 'Title');
    expect(titel.fundstellen.filter((s) => s.art === 'definition').map((s) => s.angabe)).toEqual([
      'key',
      'display',
      'checks',
    ]);
  });

  it('nennt bei einem einteiligen Schlüssel die Verweis-Spalten, die auf die Tabelle zeigen', async () => {
    const b = bestand();
    const titel = await nachweis(b, 'title');
    expect(titel.fundstellen.filter((s) => s.art === 'verweisSpalte')).toEqual([
      { art: 'verweisSpalte', pfad: b.dateien.buecher, tabelle: 'Library', feld: 'vorgaenger' },
      { art: 'verweisSpalte', pfad: b.dateien.ausleihen, tabelle: 'Loans', feld: 'book' },
    ]);
    const seiten = await nachweis(b, 'pages');
    expect(seiten.fundstellen.filter((s) => s.art === 'verweisSpalte')).toEqual([]);
  });
});

// --- Geänderte Definition und Umschreiben (AK5) -------------------------------------------

describe('Verwendungsnachweis je Feld: Vorschau und Umschreiben (AK5)', () => {
  it('läuft gegen eine geänderte Definition, ohne zu schreiben, und findet den alten Namen weiter', async () => {
    const b = bestand();
    const vorher = Object.fromEntries(
      Object.values(b.dateien).map((p) => [p, fs.readFileSync(p, 'utf8')]),
    );
    const nurLesen = { readFile: (...a) => fs.promises.readFile(...a) };
    const geaendert = {
      fields: [
        { name: 'title' },
        { name: 'seiten', type: 'number' },
        { name: 'vorgaenger', type: 'record', options: { table: 'Library' } },
      ],
      key: 'title',
      display: 'title',
      checks: ['seiten < 5000'],
    };
    const antwort = await verwendungDesFeldes({
      fsp: nurLesen,
      wurzel: b.wurzel,
      sicht: b.sicht,
      tabelle: 'Library',
      feld: 'pages',
      definition: geaendert,
    });
    expect(antwort.status).toBe('ready');
    expect(antwort.fundstellen.filter((s) => s.art === 'definition')).toEqual([]);
    expect(inDatei(antwort, b.dateien.maske)).toHaveLength(3);
    expect(inDatei(antwort, b.dateien.abfrage)).toHaveLength(3);
    for (const [p, text] of Object.entries(vorher)) expect(fs.readFileSync(p, 'utf8')).toBe(text);
  });

  it('nach dem Umschreiben allein an den gelieferten Stellen nennt keine Datei das Feld mehr', async () => {
    const b = bestand();
    const antwort = await nachweis(b, 'pages');
    const jeDatei = new Map();
    for (const s of antwort.fundstellen) {
      if (typeof s.zeile !== 'number') continue;
      if (!jeDatei.has(s.pfad)) jeDatei.set(s.pfad, []);
      jeDatei.get(s.pfad).push(s);
    }
    for (const [pfad, stellen] of jeDatei) {
      const zeilen = fs.readFileSync(pfad, 'utf8').split('\n');
      stellen.sort((x, y) => y.zeile - x.zeile || y.spalte - x.spalte);
      for (const s of stellen) {
        const z = zeilen[s.zeile - 1];
        expect(z.slice(s.spalte - 1, s.spalte - 1 + s.laenge)).toBe(s.geschrieben);
        zeilen[s.zeile - 1] =
          z.slice(0, s.spalte - 1) + 'seiten' + z.slice(s.spalte - 1 + s.laenge);
      }
      fs.writeFileSync(pfad, zeilen.join('\n'), 'utf8');
    }
    const danach = await nachweis(b, 'pages');
    expect(danach.fundstellen.filter((s) => typeof s.zeile === 'number')).toEqual([]);
    // Freier Text, this.<Name>, die Datei-Ebene und der zitierte Block bleiben.
    const abfrage = fs.readFileSync(b.dateien.abfrage, 'utf8');
    expect(abfrage).toContain('WHERE seiten > this.pages');
    expect(abfrage).toContain('mehr als `pages` Seiten');
    const notiz = fs.readFileSync(b.dateien.notiz, 'utf8');
    expect(notiz).toContain('Hier steht pages als freier Text.');
    expect(notiz).toContain('LIST FROM "Library" WHERE pages > 3');
    expect(notiz).toContain('LIST RECORDS FROM "Library" WHERE pages > 3');
    expect(notiz).toContain('TABLE RECORDS note AS "pages" FROM "Library" WHERE note = "pages"');
    const maske = fs.readFileSync(b.dateien.maske, 'utf8');
    expect(maske).toContain('Freier Text nennt pages und title, \\{{field:pages}} ist maskiert.');
    expect(maske).toContain('Mitten im Satz {{when:pages > 1}} ist kein Marker.');
  });
});

// --- Sichten und Datei-Abfragen einer Kartei-Tabelle (AK8, O12, O13) ------------------------

const AUTOREN = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '    - name: born',
  '      type: number',
  '  views:',
  '    - Books by this author',
  '  lastId: 0',
  '---',
  '',
];

const AUTOREN_BUECHER = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title',
  '    - name: author',
  '  lastId: 0',
  '---',
  '',
];

const SICHT = [
  '---',
  'db-query:',
  '---',
  '',
  'Unter jeder Karteikarte meint this.name die Karteikarte.',
  '',
  '```perspective-query',
  'TABLE RECORDS title',
  'FROM "Library"',
  'WHERE author = this.Name AND this.file.name != ""',
  '```',
  '',
];

const GEWOEHNLICHE_ABFRAGE = [
  '---',
  'db-query:',
  'name: x',
  '---',
  '',
  '```perspective-query',
  'TABLE RECORDS title FROM "Library" WHERE author = this.name',
  '```',
  '',
];

const DATEI_ABFRAGEN = [
  '# Autoren',
  '',
  '```perspective-query',
  'LIST FROM "Authors" WHERE born > 1900 SORT Born',
  '```',
  '',
  '```perspective-query',
  'LIST FROM "Library" WHERE born > 1900',
  '```',
  '',
  '```perspective-query',
  'LIST FROM -"Authors" WHERE born > 1900',
  '```',
  '',
];

function karteiBestand() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-verwendung-kartei-'));
  tmpDirs.push(wurzel);
  fs.mkdirSync(path.join(wurzel, 'Authors'));
  const dateien = {};
  const lege = (schluessel, name, zeilen) => {
    dateien[schluessel] = path.join(wurzel, name);
    fs.writeFileSync(dateien[schluessel], zeilen.join('\n'), 'utf8');
  };
  lege('autoren', path.join('Authors', 'Authors.md'), AUTOREN);
  lege('sicht', path.join('Authors', 'Books by this author.md'), SICHT);
  lege('buecher', 'Library.md', AUTOREN_BUECHER);
  lege('abfrage', 'By Name.md', GEWOEHNLICHE_ABFRAGE);
  lege('dateiAbfragen', 'Autoren.md', DATEI_ABFRAGEN);
  const marken = new Map([
    [dateien.autoren, ['table']],
    [dateien.sicht, ['query']],
    [dateien.buecher, ['table']],
    [dateien.abfrage, ['query']],
  ]);
  const files = new Map(Object.values(dateien).map((p) => [p, {}]));
  return { wurzel, dateien, sicht: { files, dbKindsPerFile: marken } };
}

async function karteiNachweis(b, feld) {
  return verwendungDesFeldes({
    fsp: fs.promises,
    wurzel: b.wurzel,
    sicht: b.sicht,
    tabelle: 'Authors',
    feld,
  });
}

describe('Verwendungsnachweis je Feld: Sichten und Datei-Abfragen einer Kartei-Tabelle (AK8)', () => {
  it('nennt this.<Name> in einer Sicht der Kartei-Tabelle, als Stelle nur das Segment <Name>', async () => {
    const b = karteiBestand();
    const antwort = await karteiNachweis(b, 'name');
    expect(antwort.status).toBe('ready');
    expect(inDatei(antwort, b.dateien.sicht)).toEqual([
      {
        art: 'abfrage',
        ...lage(SICHT, 'WHERE', 'Name'),
        laenge: 4,
        geschrieben: 'Name',
        rolle: 'ausdruck',
      },
    ]);
  });

  it('nennt this.<Name> in einer gewöhnlichen Abfrage-Datei weiter nicht', async () => {
    const b = karteiBestand();
    const antwort = await karteiNachweis(b, 'name');
    expect(inDatei(antwort, b.dateien.abfrage)).toEqual([]);
  });

  it('nennt eine Abfrage der Datei-Ebene über den Kartei-Ordner als mögliche Fundstelle, die nicht umgeschrieben wird', async () => {
    const b = karteiBestand();
    const antwort = await karteiNachweis(b, 'born');
    const stellen = antwort.fundstellen.filter((s) => s.pfad === b.dateien.dateiAbfragen);
    expect(stellen).toEqual([
      {
        art: 'dateiAbfrage',
        pfad: b.dateien.dateiAbfragen,
        ...lage(DATEI_ABFRAGEN, '"Authors" WHERE', 'born'),
        laenge: 4,
        geschrieben: 'born',
        rolle: 'ausdruck',
        umschreiben: false,
      },
      {
        art: 'dateiAbfrage',
        pfad: b.dateien.dateiAbfragen,
        ...lage(DATEI_ABFRAGEN, '"Authors" WHERE', 'Born'),
        laenge: 4,
        geschrieben: 'Born',
        rolle: 'ausdruck',
        umschreiben: false,
      },
    ]);
    // Allein die mögliche Fundstelle trägt das Kennzeichen.
    expect(antwort.fundstellen.filter((s) => 'umschreiben' in s)).toEqual(stellen);
  });

  it('nennt eine Abfrage der Datei-Ebene über einen anderen Ordner oder unter Ausschluss nicht', async () => {
    const b = karteiBestand();
    const antwort = await karteiNachweis(b, 'born');
    const zeilen = antwort.fundstellen
      .filter((s) => s.pfad === b.dateien.dateiAbfragen)
      .map((s) => s.zeile);
    expect(zeilen).toEqual([4, 4]);
    // Ohne Kartei-Form nennt dieselbe Datei-Ebene nichts.
    const tabelle = await verwendungDesFeldes({
      fsp: fs.promises,
      wurzel: b.wurzel,
      sicht: b.sicht,
      tabelle: 'Library',
      feld: 'born',
    });
    expect(tabelle.fundstellen).toEqual([]);
  });
});

// --- Lagen ohne Gegenstand -------------------------------------------------------------------

describe('Verwendungsnachweis je Feld: Lagen', () => {
  it('meldet eine unbekannte Tabelle, eine fehlende Sicht und einen fehlenden Dateizugriff', async () => {
    const b = bestand();
    expect(
      await verwendungDesFeldes({
        fsp: fs.promises,
        wurzel: b.wurzel,
        sicht: b.sicht,
        tabelle: 'Fremd',
        feld: 'x',
      }),
    ).toEqual({ status: 'error', code: LAGEN.tabelleUnbekannt });
    expect(
      await verwendungDesFeldes({
        fsp: fs.promises,
        wurzel: b.wurzel,
        sicht: null,
        tabelle: 'Library',
        feld: 'pages',
      }),
    ).toEqual({ status: 'unavailable', tabelle: null, fundstellen: [] });
    await expect(
      verwendungDesFeldes({ wurzel: b.wurzel, sicht: b.sicht, tabelle: 'Library', feld: 'x' }),
    ).rejects.toThrow(TypeError);
  });

  it('nennt eine nicht lesbare Datei als Lücke, statt sie still zu übergehen', async () => {
    const b = bestand();
    const fehlt = path.join(b.wurzel, 'Weg.md');
    b.sicht.files.set(fehlt, {});
    const antwort = await nachweis(b, 'pages');
    expect(antwort.unlesbar).toEqual([fehlt]);
    expect(antwort.fundstellen.length).toBeGreaterThan(0);
  });
});
