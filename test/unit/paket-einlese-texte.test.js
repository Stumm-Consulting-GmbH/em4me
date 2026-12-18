// 4T-002771 (Epic 3E-000269, Entwurf E2): Unit-Tests der Texte des ersten
// Schritts beim Einlesen eines Pakets. Je Funktion das erwartete Ergebnis
// Zeichen für Zeichen, beide Ablage-Formen der Tabelle (ungeteilt und geteilt
// mit offenem Block), die Selbstprüfung über den vorhandenen Leser und die
// Abweisung statt stiller Weitergabe.
import { describe, it, expect } from 'vitest';
import {
  FEHLER_CODES,
  steckbriefOhneRollen,
  tabelleOhneDatensaetze,
  karteikarteOhneKennung,
  definitionMitHerkunft,
  definitionMitSchritten,
} from '../../src/shared/paket/einlese-texte.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { parseSteckbrief } from '../../src/shared/database/database-steckbrief.js';
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import { readPartLine } from '../../src/shared/document-parts.js';
import { schreibeDatensaetze } from '../../src/shared/database/record-write.js';
import { parseRecordBlock } from '../../src/shared/database/record-block.js';
import { karteikartenArt, KARTEIKARTEN_ARTEN } from '../../src/shared/database/karteikarte.js';
import { parseTableDefinition } from '../../src/shared/database/table-definition.js';
import { STECKBRIEF, LIBRARY_KOPF, PERSONEN_KOPF } from './paket-bereich-helfer.js';

function kopfDaten(text) {
  return extractFrontmatter(text.replace(/^\uFEFF/, '')).data;
}

// 4T-002772 (E3): Der erste Schritt setzt an jedem Feld die Herkunft; die
// erwarteten Kopf-Daten bekommen sie hier ebenso.
function mitHerkunft(daten) {
  const kopie = JSON.parse(JSON.stringify(daten));
  for (const f of kopie['db-table'].fields) f.origin = 'package';
  return kopie;
}

const UNGETEILT = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title # Titel',
  '    - name: pages',
  '      type: number',
  '  lastId: 2',
  '---',
  '',
  '# Bücher',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| 224',
  '',
  '|- id="r-00002"',
  '| Dune',
  '| 412',
  '```',
  '',
  'Text dahinter.',
  '',
].join('\n');

describe('steckbriefOhneRollen', () => {
  it('entfernt roles und defaultRole samt Folge-Zeilen, alles andere bleibt', () => {
    const e = steckbriefOhneRollen(STECKBRIEF);
    expect(e.ok).toBe(true);
    expect(e.entfernt).toEqual(['roles', 'defaultRole']);
    expect(e.text).toBe(
      [
        '---',
        'db-database:',
        '  name: Library',
        '  schemaVersion: "1.0"',
        '  users:',
        '    anna: librarian # Leitung',
        '    vera: assistant',
        '---',
        '',
        '# Library Database',
        '',
      ].join('\n'),
    );
    const erwartet = parseSteckbrief(kopfDaten(STECKBRIEF));
    const nachher = parseSteckbrief(kopfDaten(e.text));
    expect(nachher.name).toBe(erwartet.name);
    expect(kopfDaten(e.text)['db-database'].roles).toBeUndefined();
    expect(kopfDaten(e.text)['db-database'].defaultRole).toBeUndefined();
  });

  it('lässt einen Steckbrief ohne Rollen unverändert', () => {
    const ohne = '---\ndb-database:\n  name: Kunden\n---\n\nText\n';
    expect(steckbriefOhneRollen(ohne)).toEqual({ ok: true, text: ohne, entfernt: [] });
  });

  it('entfernt eine allein stehende Vorgabe-Rolle mit Kommentar am Ende, CRLF und BOM bleiben', () => {
    const vorher =
      '\uFEFF---\r\ndb-database:\r\n  name: K\r\n  defaultRole: leser # Vorgabe\r\n  package:\r\n    revision: 2\r\n---\r\n';
    const e = steckbriefOhneRollen(vorher);
    expect(e.ok).toBe(true);
    expect(e.text).toBe(
      '\uFEFF---\r\ndb-database:\r\n  name: K\r\n  package:\r\n    revision: 2\r\n---\r\n',
    );
    expect(e.entfernt).toEqual(['defaultRole']);
  });

  it('weist ab: kein Steckbrief, unlesbarer Kopf, Behälter in einer Zeile', () => {
    expect(steckbriefOhneRollen('---\ndb-table:\n  fields: []\n---\n').code).toBe('keinSteckbrief');
    expect(steckbriefOhneRollen('---\ndb-database: [\n---\n').code).toBe('kopfUnlesbar');
    expect(steckbriefOhneRollen('---\ndb-database: { roles: { a: all } }\n---\n').code).toBe(
      'behaelterInline',
    );
  });

  it('entfernt eine Rolle in Fluss-Schreibweise samt ihrer einen Zeile', () => {
    const vorher = '---\ndb-database:\n  name: K\n  roles: { a: all }\n---\n';
    const e = steckbriefOhneRollen(vorher);
    expect(e.ok).toBe(true);
    expect(e.text).toBe('---\ndb-database:\n  name: K\n---\n');
  });
});

describe('tabelleOhneDatensaetze', () => {
  it('ungeteilt: entfernt die Zeilen im Block, Zaun und alles Übrige bleiben', () => {
    const e = tabelleOhneDatensaetze(UNGETEILT);
    expect(e.ok).toBe(true);
    expect(e.text).toBe(
      [
        '---',
        'db-table:',
        '  fields:',
        '    - name: title # Titel',
        '      origin: package',
        '    - name: pages',
        '      origin: package',
        '      type: number',
        '  lastId: 2',
        '---',
        '',
        '# Bücher',
        '',
        '```perspective-records',
        '```',
        '',
        'Text dahinter.',
        '',
      ].join('\n'),
    );
    expect(e.entfernt).toEqual({ zeilen: 7, teilZeile: false, zaunErgaenzt: false });
    expect(kopfDaten(e.text)).toEqual(mitHerkunft(kopfDaten(UNGETEILT)));
    expect(datensatzRumpf(e.text)).toBeNull();
  });

  it('geteilt: Teil-Zeile fällt, der offene Block wird in der Kopf-Datei geschlossen', () => {
    const e = tabelleOhneDatensaetze(LIBRARY_KOPF);
    expect(e.ok).toBe(true);
    expect(e.entfernt).toEqual({ zeilen: 6, teilZeile: true, zaunErgaenzt: true });
    expect(readPartLine(e.text)).toBeNull();
    expect(e.text.endsWith('```perspective-records\n```\n')).toBe(true);
    const erwartet = kopfDaten(LIBRARY_KOPF);
    delete erwartet['doc-part'];
    expect(kopfDaten(e.text)).toEqual(mitHerkunft(erwartet));
    // Der Hochwasserstand des Erstellers bleibt, damit gelöschte Kennungen
    // nicht wieder vergeben werden.
    expect(kopfDaten(e.text)['db-table'].lastId).toBe(3);
  });

  it('das Ergebnis nimmt mitgebrachte Kennungen über den Schreibweg wieder auf', () => {
    const leer = tabelleOhneDatensaetze(LIBRARY_KOPF).text;
    const felder = [{ name: 'title' }, { name: 'pages', type: 'number' }];
    const geschrieben = schreibeDatensaetze(leer, felder, [
      { art: 'create', id: 'r-00003', zellen: ['Neuromancer', '271'] },
    ]);
    expect(geschrieben.ok).toBe(true);
    const rumpf = datensatzRumpf(geschrieben.text);
    const gelesen = parseRecordBlock(rumpf.rumpf, felder);
    expect(gelesen.records.map((r) => r.id)).toEqual(['r-00003']);
    // Genau ein Zaun-Paar, kein zweiter Block.
    expect(geschrieben.text.match(/```perspective-records/g)).toHaveLength(1);
  });

  it('CRLF und offener Block ohne Umbruch am Ende', () => {
    const vorher =
      '---\r\ndb-table:\r\n  fields:\r\n    - name: a\r\n---\r\n````perspective-records\r\n|- id="r-00001"\r\n| x';
    const e = tabelleOhneDatensaetze(vorher);
    expect(e.ok).toBe(true);
    expect(e.text).toBe(
      '---\r\ndb-table:\r\n  fields:\r\n    - name: a\r\n      origin: package\r\n---\r\n````perspective-records\r\n````',
    );
  });

  it('Kartei-Form ohne Block und Tabelle ohne Block: nur die Herkunft kommt hinzu', () => {
    const e = tabelleOhneDatensaetze(PERSONEN_KOPF);
    expect(e).toEqual({
      ok: true,
      text: PERSONEN_KOPF.replace(/( {4}- name: \w+\n)/g, '$1      origin: package\n'),
      entfernt: { zeilen: 0, teilZeile: false, zaunErgaenzt: false },
    });
  });

  it('weist ab: keine Tabelle, unlesbarer Kopf', () => {
    expect(tabelleOhneDatensaetze('---\ndb-database:\n  name: K\n---\n').code).toBe('keineTabelle');
    expect(tabelleOhneDatensaetze('---\ndb-table: [\n---\n').code).toBe('kopfUnlesbar');
  });

  it('Selbstprüfung: eine Teil-Zeile im Fluss-Dateikopf wird abgewiesen statt übergangen', () => {
    // Der ganze Dateikopf steht als ein Fluss-Objekt in einer Zeile; die
    // Zeilen-Regel findet die Teil-Zeile nicht, und stehen bleiben darf sie nicht.
    const vorher =
      '---\n{ "doc-part": "v1|1|T", "db-table": { "fields": [] } }\n---\n```perspective-records\n';
    const e = tabelleOhneDatensaetze(vorher);
    expect(e.ok).toBe(false);
    expect(FEHLER_CODES).toContain(e.code);
  });
});

describe('definitionMitHerkunft (4T-002772, E3)', () => {
  it('Definitions-Datei der Kartei-Form: jedes Feld bekommt die Angabe hinter der Strich-Zeile', () => {
    const e = definitionMitHerkunft(PERSONEN_KOPF);
    expect(e.ok).toBe(true);
    expect(e.gesetzt).toBe(2);
    expect(e.text).toBe(
      [
        '---',
        'db-table:',
        '  storage: cards',
        '  fields:',
        '    - name: name',
        '      origin: package',
        '      required: true',
        '    - name: ort',
        '      origin: package',
        '  key: name',
        '  lastId: 2',
        '---',
        '',
        '# Personen',
        '',
      ].join('\n'),
    );
    const felder = parseTableDefinition(kopfDaten(e.text)).fields;
    expect(felder.map((f) => f.origin)).toEqual(['package', 'package']);
  });

  it('eine vorhandene Angabe bekommt den Wert, eine zweite entsteht nicht', () => {
    const vorher =
      '---\ndb-table:\n  fields:\n    - name: a\n      origin: lokal\n    - origin: package\n      name: b\n---\n';
    const e = definitionMitHerkunft(vorher);
    expect(e.ok).toBe(true);
    expect(e.text).toBe(
      '---\ndb-table:\n  fields:\n    - name: a\n      origin: package\n    - origin: package\n      name: b\n---\n',
    );
  });

  it('CRLF und BOM bleiben, Kommentare auf der Strich-Zeile ebenso', () => {
    const vorher = '\uFEFF---\r\ndb-table:\r\n  fields:\r\n    - name: a # erstes\r\n---\r\n';
    const e = definitionMitHerkunft(vorher);
    expect(e.text).toBe(
      '\uFEFF---\r\ndb-table:\r\n  fields:\r\n    - name: a # erstes\r\n      origin: package\r\n---\r\n',
    );
  });

  it('ohne Feld-Einträge bleibt der Text unverändert', () => {
    for (const vorher of ['---\ndb-table:\n---\n', '---\ndb-table:\n  fields: []\n---\n']) {
      expect(definitionMitHerkunft(vorher)).toEqual({ ok: true, text: vorher, gesetzt: 0 });
    }
  });

  it('weist Fluss-Form und Strich-Zeile ohne Angabe mit herkunftNichtSetzbar ab', () => {
    const faelle = [
      '---\ndb-table:\n  fields:\n    - {name: a, type: string}\n---\n',
      '---\ndb-table:\n  fields: [{name: a}]\n---\n',
      '---\ndb-table: {fields: [{name: a}]}\n---\n',
      '---\ndb-table:\n  fields:\n    -\n      name: a\n---\n',
      '---\ndb-table:\n  fields:\n    - name: a\n    - {name: b}\n---\n',
    ];
    for (const vorher of faelle)
      expect(definitionMitHerkunft(vorher).code).toBe('herkunftNichtSetzbar');
  });

  it('Selbstprüfung: ein Eintrag, den die Zeilen-Regel verfälschte, wird abgewiesen', () => {
    const vorher = '---\ndb-table:\n  fields:\n    - label: >\n        lang\n      name: a\n---\n';
    const e = definitionMitHerkunft(vorher);
    expect(e.ok).toBe(false);
    expect(FEHLER_CODES).toContain(e.code);
  });

  it('weist ab: keine Tabelle, unlesbarer Kopf', () => {
    expect(definitionMitHerkunft('---\ndb-database:\n  name: K\n---\n').code).toBe('keineTabelle');
    expect(definitionMitHerkunft('---\ndb-table: [\n---\n').code).toBe('kopfUnlesbar');
  });
});

describe('karteikarteOhneKennung', () => {
  const KARTE = '---\ndb-record: r-00002 # Kennung\nname: Alan\nort: Wilmslow\n---\n\n# Alan\n';

  it('entfernt die Kennungs-Zeile, die übrigen Werte und der Freitext bleiben', () => {
    const e = karteikarteOhneKennung(KARTE);
    expect(e).toEqual({
      ok: true,
      text: '---\nname: Alan\nort: Wilmslow\n---\n\n# Alan\n',
      kennung: 'r-00002',
    });
    const art = karteikartenArt({
      pfad: 'P/Alan.md',
      frontmatter: kopfDaten(e.text),
      tabellenPfad: 'P/Personen.md',
    }).art;
    expect(art).toBe(KARTEIKARTEN_ARTEN.ohneKennung);
  });

  it('liefert die Kennung in der aufgefüllten Schreibweise', () => {
    const e = karteikarteOhneKennung('---\nname: A\ndb-record: r-7\n---\n');
    expect(e).toEqual({ ok: true, text: '---\nname: A\n---\n', kennung: 'r-00007' });
  });

  it('lässt ein Dokument ohne Kennung unverändert', () => {
    const ohne = '---\nname: A\n---\n';
    expect(karteikarteOhneKennung(ohne)).toEqual({ ok: true, text: ohne, kennung: null });
  });

  it('weist eine andere Datenbank-Datei und einen unlesbaren Kopf ab', () => {
    expect(karteikarteOhneKennung('---\ndb-record: r-1\ndb-form:\n  table: T\n---\n').code).toBe(
      'keineKarteikarte',
    );
    expect(karteikarteOhneKennung('---\ndb-record: [\n---\n').code).toBe('kopfUnlesbar');
  });

  it('Selbstprüfung: eine Kennung im Fluss-Dateikopf wird abgewiesen statt übergangen', () => {
    const e = karteikarteOhneKennung('---\n{ "db-record": "r-1", "name": "A" }\n---\n');
    expect(e).toMatchObject({ ok: false, code: 'selbstpruefung' });
  });
});

// 4T-002773 (E2): Kennung und Nummer des Pakets an jedem Schema-Schritt.
describe('definitionMitSchritten (4T-002773, E2)', () => {
  const KENNUNG = 'P-1';
  const MIT_SCHRITTEN = [
    '---',
    'db-table:',
    '  fields:',
    '    - name: title',
    '  schemaSteps:',
    '    - n: 1 # erster',
    '      op: setRequired',
    '      field: title',
    '    - n: 2',
    '      op: addField',
    '      field:',
    '        name: pages',
    '        type: number',
    '      after: title',
    '---',
    '',
    '# T',
    '',
  ].join('\n');
  const schritte = (t) => parseTableDefinition(kopfDaten(t)).schemaSteps;

  it('setzt beide Angaben zeilenweise hinter die Strich-Zeile, der Rest bleibt Zeichen für Zeichen', () => {
    const e = definitionMitSchritten(MIT_SCHRITTEN, KENNUNG);
    expect(e.ok).toBe(true);
    expect(e.gesetzt).toBe(2);
    const erwartet = MIT_SCHRITTEN.replace(
      '    - n: 1 # erster\n',
      '    - n: 1 # erster\n      package: "P-1"\n      packageStep: 1\n',
    ).replace('    - n: 2\n', '    - n: 2\n      package: "P-1"\n      packageStep: 2\n');
    expect(e.text).toBe(erwartet);
    expect(schritte(e.text).map((s) => [s.n, s.package, s.packageStep])).toEqual([
      [1, 'P-1', 1],
      [2, 'P-1', 2],
    ]);
  });

  it('ersetzt Angaben eines anderen Pakets, auch auf der Strich-Zeile, und behält CRLF und BOM', () => {
    const fremd = [
      '\uFEFF---',
      'db-table:',
      '  schemaSteps:',
      '    - package: ALT',
      '      n: 1',
      '      op: deleteField',
      '      packageStep: 9',
      '      field: x',
      '---',
      '',
    ].join('\r\n');
    const e = definitionMitSchritten(fremd, KENNUNG);
    expect(e.ok).toBe(true);
    expect(e.text.startsWith('\uFEFF')).toBe(true);
    expect(
      e.text.split('\n').every((z, i, alle) => i === alle.length - 1 || z.endsWith('\r')),
    ).toBe(true);
    expect(schritte(e.text)).toEqual([
      { n: 1, op: 'deleteField', field: 'x', package: 'P-1', packageStep: 1 },
    ]);
  });

  it('lässt eine Definition ohne Schritte unverändert, in beiden Ablage-Formen', () => {
    expect(definitionMitSchritten(PERSONEN_KOPF, KENNUNG)).toEqual({
      ok: true,
      text: PERSONEN_KOPF,
      gesetzt: 0,
    });
    const leer = '---\ndb-table:\n  fields: []\n  schemaSteps: []\n---\n';
    expect(definitionMitSchritten(leer, KENNUNG)).toEqual({ ok: true, text: leer, gesetzt: 0 });
  });

  it('weist Fluss-Schreibweise, einen Eintrag ohne Block-Form und eine leere Kennung ab', () => {
    const fluss = '---\ndb-table:\n  schemaSteps: [{n: 1, op: deleteField, field: x}]\n---\n';
    expect(definitionMitSchritten(fluss, KENNUNG).code).toBe('schritteNichtSetzbar');
    const eintrag =
      '---\ndb-table:\n  schemaSteps:\n    - {n: 1, op: deleteField, field: x}\n---\n';
    expect(definitionMitSchritten(eintrag, KENNUNG).code).toBe('schritteNichtSetzbar');
    expect(definitionMitSchritten(MIT_SCHRITTEN, ' ').code).toBe('schritteNichtSetzbar');
    expect(FEHLER_CODES).toContain('schritteNichtSetzbar');
  });

  it('weist einen Text ohne Tabelle und einen unlesbaren Kopf ab', () => {
    expect(definitionMitSchritten('---\ntitle: x\n---\n', KENNUNG).code).toBe('keineTabelle');
    expect(definitionMitSchritten('---\ndb-table: [\n---\n', KENNUNG).code).toBe('kopfUnlesbar');
  });
});
