// 4T-002533 (Epic 3E-000267, Schritt 4; Entscheidung des Product Owners vom
// 2026-11-04): Der Befund der Konsistenz-Prüfung für einen Feld-Namen, den eine
// Abfrage über Datensätze nennt und ihre Tabelle nicht führt
// (`abfrageFeldUnbekannt`), am echten Einstieg `pruefeKonsistenz` und am echten
// Dateisystem im Temp-Ordner (Muster `db-konsistenz-pruefung.test.js`).
//
// Gemessen werden je ein Fall für Abfrage-Datei, Listen-Maske und Abfrage-Block
// in einem gewöhnlichen Dokument, der Verweis-Pfad, `this.<Name>` und
// `file.<Name>` ohne Befund, das bekannte Feld in anderer Schreibung ohne
// Befund, das Feld einer anderen Tabelle, Hülle und Darstellung, die Prüfung
// einer einzelnen Tabelle und die Vollständigkeit des geschlossenen Katalogs.
// Seit Schritt 5 dazu `this.<Name>` in einer Sicht einer Kartei-Tabelle, geprüft
// gegen deren Definition. Seit der Nacharbeit zu 4T-002537 (2026-11-05) dazu die
// Ausdrücke von `value` und `when` der Masken unter `maskeFeldUnbekannt`.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  KONSISTENZ_BEFUNDE,
  pruefeKonsistenz,
} from '../../src/main/database/konsistenz-pruefung.js';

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

// Ein Dateizugriff, der nur lesen kann.
const NUR_LESEN = { readFile: (...args) => fs.promises.readFile(...args) };

const BUECHER = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title',
  '    - name: author',
  '    - name: pages',
  '      type: number',
  '    - name: vorgaenger',
  '      type: record',
  '      options:',
  '        table: Library',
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
  '    - name: lager',
  '      type: record',
  '      options:',
  '        table: Gibt Es Nicht',
  '  lastId: 0',
  '---',
  '',
];

// Eine Kartei-Tabelle mit einer Sicht (O12, Entscheidung des Product Owners vom
// 2026-11-04); sie liegt in ihrem eigenen Ordner.
const KARTEI = [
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

// Legt die beiden Tabellen und die übergebenen Dokumente an. `marken` nennt je
// Dokument seine Marke (`query`); ohne Marke ist es ein gewöhnliches Dokument,
// das allein die Datei-Liste der Sicht kennt.
function bestand(dokumente = {}, marken = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-abfrage-felder-'));
  tmpDirs.push(wurzel);
  const pfade = {};
  const lege = (name, zeilen) => {
    pfade[name] = path.join(wurzel, `${name}.md`);
    fs.mkdirSync(path.dirname(pfade[name]), { recursive: true });
    fs.writeFileSync(pfade[name], zeilen.join('\n'), 'utf8');
  };
  lege('Library', BUECHER);
  lege('Loans', AUSLEIHEN);
  for (const [name, zeilen] of Object.entries(dokumente)) lege(name, zeilen);
  const karte = new Map([
    [pfade.Library, ['table']],
    [pfade.Loans, ['table']],
  ]);
  for (const [name, marke] of Object.entries(marken)) karte.set(pfade[name], [marke]);
  const files = new Map(Object.values(pfade).map((p) => [p, {}]));
  return { wurzel, pfade, sicht: { dbKindsPerFile: karte, files } };
}

function abfrageDatei(behaelter, zeilen) {
  return ['---', `db-query: ${behaelter}`, '---', '', '```perspective-query', ...zeilen, '```', ''];
}

async function befundeVon(b, tabelle = null) {
  const ergebnis = await pruefeKonsistenz({
    fsp: NUR_LESEN,
    wurzel: b.wurzel,
    sicht: b.sicht,
    tabelle,
  });
  return ergebnis.befunde.filter((x) => x.code === KONSISTENZ_BEFUNDE.abfrageFeldUnbekannt);
}

// Die Zeile der Datei, auf die ein Befund zeigt, muss den Feld-Namen tragen.
function zeileVon(befund) {
  return fs.readFileSync(befund.datei, 'utf8').split('\n')[befund.zeile - 1];
}

// --- Fälle -------------------------------------------------------------------------------

describe('Konsistenz-Prüfung: unbekannte Feld-Namen in Abfragen (4T-002533)', () => {
  it('meldet das unbekannte Feld einer Abfrage-Datei mit Datei, Zeile und Feld-Name', async () => {
    const b = bestand(
      {
        'Long Books': abfrageDatei('{}', [
          'TABLE RECORDS author, pagez',
          'FROM "Library"',
          'WHERE Pages > 500',
          'SORT pagez DESC',
        ]),
      },
      { 'Long Books': 'query' },
    );
    const befunde = await befundeVon(b);
    expect(befunde).toEqual([
      expect.objectContaining({
        code: 'konsistenzAbfrageFeldUnbekannt',
        tabelle: null,
        pfad: null,
        datei: b.pfade['Long Books'],
        zeile: 6,
        feld: 'pagez',
      }),
      expect.objectContaining({ datei: b.pfade['Long Books'], zeile: 9, feld: 'pagez' }),
    ]);
    for (const befund of befunde) expect(zeileVon(befund)).toContain(befund.feld);
  });

  it('meldet das unbekannte Feld einer Listen-Maske', async () => {
    const b = bestand(
      {
        'Loans List': abfrageDatei('{ editable: true }', [
          'TABLE RECORDS book, notiz',
          'FROM "Loans"',
        ]),
      },
      { 'Loans List': 'query' },
    );
    const befunde = await befundeVon(b);
    expect(befunde).toEqual([
      expect.objectContaining({ datei: b.pfade['Loans List'], zeile: 6, feld: 'notiz' }),
    ]);
  });

  it('meldet das unbekannte Feld eines Abfrage-Blocks in einem gewöhnlichen Dokument, nicht aber Datei-Ebene, zitierten Block und freien Text', async () => {
    const b = bestand({
      Notiz: [
        '# Notiz',
        '',
        'Freier Text nennt seiten.',
        '',
        '```perspective-query',
        'LIST RECORDS FROM "Library" WHERE seiten > 3',
        '```',
        '',
        '```perspective-query',
        'LIST FROM "Library" WHERE seiten > 3',
        '```',
        '',
        '````markdown',
        '```perspective-query',
        'LIST RECORDS FROM "Library" WHERE umfang > 3',
        '```',
        '````',
        '',
        '```perspective-query',
        'TABLE RECORDS title AS "seiten" FROM "Library" WHERE title = "seiten"',
        '```',
        '',
      ],
    });
    const befunde = await befundeVon(b);
    expect(befunde).toEqual([
      expect.objectContaining({ datei: b.pfade.Notiz, zeile: 6, feld: 'seiten' }),
    ]);
  });

  it('folgt dem Verweis-Pfad in die Ziel-Tabelle und meldet den Pfad, der dort ins Leere geht', async () => {
    const b = bestand(
      {
        Pfade: abfrageDatei('{}', [
          'TABLE RECORDS book.pages, book.Title, book.vorgaenger.author, book.record.id',
          'FROM "Loans"',
          'WHERE book.seiten > 1 AND lager.ort = "x"',
          'SORT note.laenge',
        ]),
      },
      { Pfade: 'query' },
    );
    const befunde = await befundeVon(b);
    // `book.seiten` geht in «Library» ins Leere, `note.laenge` führt über ein
    // Feld, das kein Verweis-Feld ist; `lager` zeigt auf eine unbekannte
    // Tabelle und lässt sich deshalb nicht beurteilen.
    expect(befunde.map((x) => [x.zeile, x.feld])).toEqual([
      [8, 'book.seiten'],
      [9, 'note.laenge'],
    ]);
  });

  it('meldet this.<Name> und file.<Name> nicht', async () => {
    const b = bestand(
      {
        Selbst: [
          '---',
          'db-query: {}',
          'minpages: 500',
          '---',
          '',
          '```perspective-query',
          'TABLE RECORDS title, file.name',
          'FROM "Library"',
          'WHERE pages > this.minpages AND this.gibtsnicht = 1',
          '```',
          '',
        ],
      },
      { Selbst: 'query' },
    );
    expect(await befundeVon(b)).toEqual([]);
  });

  it('meldet ein bekanntes Feld in anderer Schreibung nicht, das Feld einer anderen Tabelle aber schon', async () => {
    const b = bestand(
      {
        Bekannt: abfrageDatei('{}', [
          'TABLE RECORDS TITLE, Author, record.table FROM "library" WHERE PAGES > 1',
        ]),
        Fremd: abfrageDatei('{}', ['TABLE RECORDS book, pages FROM "Loans"']),
        Beide: abfrageDatei('{}', ['TABLE RECORDS pages, note FROM "Loans" OR "Library"']),
      },
      { Bekannt: 'query', Fremd: 'query', Beide: 'query' },
    );
    expect(await befundeVon(b)).toEqual([
      expect.objectContaining({ datei: b.pfade.Fremd, zeile: 6, feld: 'pages' }),
    ]);
  });

  it('prüft mit einer Hülle gegen alle Tabellen, ohne das Verweis-Feld der Hülle, und prüft das Feld der Darstellung', async () => {
    const b = bestand(
      {
        Baum: [
          '```perspective-query',
          'LIST RECORDS note FROM descendants([[Library#^r-00001]], gibtsnicht) WHERE umfang > 1',
          '```',
          '',
          '```perspective-query',
          'LIST RECORDS title FROM "Library" DISPLAY tree BY vorgaengr',
          '```',
          '',
        ],
      },
      { Baum: 'query' },
    );
    expect((await befundeVon(b)).map((x) => [x.zeile, x.feld])).toEqual([
      [2, 'umfang'],
      [6, 'vorgaengr'],
    ]);
  });

  it('meldet ein unbekanntes this.<Name> in einer Sicht einer Kartei-Tabelle, nicht aber in einer gewöhnlichen Abfrage-Datei', async () => {
    const b = bestand(
      {
        'Authors/Authors': KARTEI,
        'Authors/Books by this author': abfrageDatei('{}', [
          'TABLE RECORDS title FROM "Library"',
          'WHERE author = this.nam',
        ]),
        Gewoehnlich: abfrageDatei('{}', [
          'TABLE RECORDS title FROM "Library" WHERE author = this.nam',
        ]),
      },
      {
        'Authors/Authors': 'table',
        'Authors/Books by this author': 'query',
        Gewoehnlich: 'query',
      },
    );
    const befunde = await befundeVon(b);
    expect(befunde).toEqual([
      expect.objectContaining({
        code: 'konsistenzAbfrageFeldUnbekannt',
        datei: b.pfade['Authors/Books by this author'],
        zeile: 7,
        feld: 'this.nam',
      }),
    ]);
    for (const befund of befunde) expect(zeileVon(befund)).toContain(befund.feld);
  });

  it('meldet ein bekanntes this.<Name> in einer Sicht nicht, auch in anderer Schreibung und neben this.file.<Name>', async () => {
    const b = bestand(
      {
        'Authors/Authors': KARTEI,
        'Authors/Books by this author': abfrageDatei('{}', [
          'TABLE RECORDS title FROM "Library"',
          'WHERE author = this.Name AND this.file.name != "" AND this.born > 1',
        ]),
      },
      { 'Authors/Authors': 'table', 'Authors/Books by this author': 'query' },
    );
    expect(await befundeVon(b)).toEqual([]);
  });

  it('übergeht die Abfragen bei der Prüfung einer einzelnen Tabelle', async () => {
    const b = bestand(
      { Fremd: abfrageDatei('{}', ['TABLE RECORDS seiten FROM "Library"']) },
      { Fremd: 'query' },
    );
    expect(await befundeVon(b)).toHaveLength(1);
    expect(await befundeVon(b, 'Library')).toEqual([]);
  });

  it('hält den Katalog geschlossen: genau ein neuer Eintrag für die Abfrage-Felder', () => {
    expect(Object.isFrozen(KONSISTENZ_BEFUNDE)).toBe(true);
    expect(Object.keys(KONSISTENZ_BEFUNDE).sort()).toEqual(
      [
        'schluesselDoppelt',
        'kennungDoppelt',
        'hochwasserstandZuNiedrig',
        'verweisTabelleUnbekannt',
        'verweisZielFehlt',
        'verweisMehrdeutig',
        'verweisSchluesselMehrteilig',
        'datensatzregelVerletzt',
        'pruefregelVerletzt',
        'pflichtFehlt',
        'typVerletzt',
        'zellenZahl',
        'maskeFeldUnbekannt',
        'maskePlatzhalterUnbekannt',
        'maskeAusdruckUngueltig',
        'maskeEndOhneWhen',
        'maskeWhenOhneEnd',
        'maskeBedingungUngueltig',
        'maskePfadUnbekannt',
        'maskeTabelleUnbekannt',
        'maskeAngabeUnbekannt',
        'maskeAngabeFremd',
        'definitionUnlesbar',
        'listeAngabeUnbrauchbar',
        'listeHandgriffUnbekannt',
        'listeMaskeUnbekannt',
        'maskeListeDateiUnbekannt',
        'maskeListeNichtBearbeitbar',
        'maskeListeBeziehungFehlt',
        'maskeListeBeziehungMehrdeutig',
        'maskeListeAbfrageUngueltig',
        'steckbriefRollen',
        'karteiMitDatensaetzen',
        'karteiOhneKennung',
        'karteiKennungUnbrauchbar',
        'karteiOrdnerMehrdeutig',
        'karteiProfilTypAbweichend',
        'abfrageFeldUnbekannt',
        // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antworten 111,
        // 117 und 122): Werte im reservierten Feld und ausgelassene Teil-Dateien.
        'feldReserviert',
        'teilAusgelassen',
        // 4T-002638 (Schritt 8): Gegenstück zu `karteiMitDatensaetzen`, die
        // zurückgebliebene Karteikarte im Ordner einer Tabelle in Tabellen-Form.
        'karteikarteZurueckgeblieben',
        // 4T-003219: ein Dokument im Ordner einer Kartei-Tabelle mit unlesbarem
        // Dateikopf.
        'karteikarteUnlesbar',
      ].sort(),
    );
    expect(KONSISTENZ_BEFUNDE.abfrageFeldUnbekannt).toBe('konsistenzAbfrageFeldUnbekannt');
  });
});

// --- Ausdrücke der Masken (4T-002537, Nacharbeit vom 2026-11-05) -------------------------

// Die Vorschau des Löschens sagt zu, dass die Prüfung jede Stelle meldet, die
// danach ins Leere zeigt; dazu gehören die Ausdrücke von `value` und `when`.
// Gemeldet wird unter dem bestehenden Befund `maskeFeldUnbekannt`.
describe('Konsistenz-Prüfung: unbekannte Feld-Namen in Ausdrücken der Masken (4T-002537)', () => {
  const maske = (tabelle, zeilen) => ['---', 'db-form:', `  table: ${tabelle}`, '---', ...zeilen];
  async function maskenBefunde(b) {
    const ergebnis = await pruefeKonsistenz({ fsp: NUR_LESEN, wurzel: b.wurzel, sicht: b.sicht });
    return ergebnis.befunde.filter((x) => x.code === KONSISTENZ_BEFUNDE.maskeFeldUnbekannt);
  }

  it('meldet den unbekannten Namen in value und when, auch über einen Verweis-Pfad, je Zeile und Name einmal', async () => {
    const b = bestand(
      {
        'Library Form': maske('Library', [
          'Lesezeit: {{value:pagez / 40}} Tage',
          '{{when:onloan}}',
          'Verliehen.',
          '{{end}}',
          '{{field:onloan}} {{value:onloan}}',
          'Vorgänger: {{value:vorgaenger.pagez}} {{value:vorgaenger.pages}}',
          'Bekannt: {{value:Pages}} {{value:record.id}} {{value:"onloan"}} {{value:this.x}}',
          'Im Satz bleibt {{when:onloan}} Text.',
          '',
        ]),
        'Loans Form': maske('Loans', [
          '{{when:book.onloan}}',
          'Verliehen.',
          '{{end}}',
          '{{value:book.title}} {{value:lager.irgendwas}}',
          '',
        ]),
      },
      { 'Library Form': 'form', 'Loans Form': 'form' },
    );
    const befunde = await maskenBefunde(b);
    expect(befunde.map((x) => [path.basename(x.datei), x.zeile, x.feld])).toEqual([
      ['Library Form.md', 5, 'pagez'],
      ['Library Form.md', 6, 'onloan'],
      ['Library Form.md', 9, 'onloan'],
      ['Library Form.md', 10, 'vorgaenger.pagez'],
      ['Loans Form.md', 5, 'book.onloan'],
    ]);
    expect(befunde[0]).toMatchObject({ tabelle: 'Library', pfad: b.pfade.Library });
    for (const x of befunde) expect(zeileVon(x).toLowerCase()).toContain(x.feld.toLowerCase());
  });

  it('meldet eine Maske mit bekannten Namen in value und when nicht', async () => {
    const b = bestand(
      {
        'Library Form': maske('Library', [
          '{{when:pages > 500 AND vorgaenger.title != ""}}',
          '{{value:upper(title)}} {{value:vorgaenger.vorgaenger.author}}',
          '{{end}}',
          '',
        ]),
      },
      { 'Library Form': 'form' },
    );
    expect(await maskenBefunde(b)).toEqual([]);
  });
});
