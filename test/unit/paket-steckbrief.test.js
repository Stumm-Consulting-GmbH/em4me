// 4T-002769 (Epic 3E-000269, Entwurf A4 und A5): Unit-Tests der zwei Eingriffe
// am Steckbrief. Die Zuordnung der Anmeldenamen fällt samt Block und nur auf
// der unmittelbaren Ebene des Behälters; Kennung und Stand des Pakets werden
// gelesen und punktgenau geschrieben. Je Fall das erwartete Ergebnis Zeichen
// für Zeichen und der Vergleich über `parseSteckbrief`.
import { describe, it, expect } from 'vitest';
import {
  USERS_KEY,
  PAKET_KEY,
  PAKET_ID_KEY,
  PAKET_REVISION_KEY,
  FEHLER_CODES,
  steckbriefOhneZuordnung,
  lesePaketAngaben,
  schreibePaketAngaben,
} from '../../src/shared/database/paket-steckbrief.js';
import { parseSteckbrief } from '../../src/shared/database/database-steckbrief.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';

const ID = '3f2a6b1c-9d4e-4f5a-8b6c-7d8e9f0a1b2c';
const ID2 = 'a1b2c3d4-e5f6-4a7b-9c8d-0e1f2a3b4c5d';

function steckbriefVon(text) {
  return parseSteckbrief(extractFrontmatter(text.replace(/^\uFEFF/, '')).data);
}

// parseSteckbrief am Ergebnis liefert dieselben Angaben wie am Eingang außer
// der Zuordnung.
function pruefeOhneZuordnung(vorher, ergebnis) {
  expect(ergebnis.ok).toBe(true);
  const erwartet = steckbriefVon(vorher);
  delete erwartet.users;
  expect(steckbriefVon(ergebnis.text)).toEqual(erwartet);
  const behaelter = extractFrontmatter(ergebnis.text.replace(/^\uFEFF/, '')).data['db-database'];
  expect(behaelter[USERS_KEY]).toBeUndefined();
}

const ROLLEN = '  roles:\n    leser:\n      read: [Kunden]\n  defaultRole: leser\n';

describe('steckbriefOhneZuordnung', () => {
  it('Block-Form als letzte Angabe', () => {
    const vorher = `---\ndb-database:\n  name: Kunden\n${ROLLEN}  users:\n    anna: leser\n    bert: leser\n---\n\nText\n`;
    const e = steckbriefOhneZuordnung(vorher);
    pruefeOhneZuordnung(vorher, e);
    expect(e.text).toBe(`---\ndb-database:\n  name: Kunden\n${ROLLEN}---\n\nText\n`);
    expect(e.entfernt).toBe(true);
  });

  it('als mittlere Angabe, mit Leerzeile und Kommentar im Block; Leerzeile dahinter bleibt', () => {
    const vorher = `---\ndb-database:\n  name: Kunden\n  users:\n    # Zuordnung\n    anna: leser\n\n    bert: leser  # neu\n\n${ROLLEN}---\n`;
    const e = steckbriefOhneZuordnung(vorher);
    pruefeOhneZuordnung(vorher, e);
    expect(e.text).toBe(`---\ndb-database:\n  name: Kunden\n\n${ROLLEN}---\n`);
  });

  it('Fluss-Wert in derselben Zeile: die eine Zeile fällt', () => {
    const vorher = `---\ndb-database:\n  name: Kunden\n  users: { anna: leser }\n${ROLLEN}---\n`;
    const e = steckbriefOhneZuordnung(vorher);
    pruefeOhneZuordnung(vorher, e);
    expect(e.text).toBe(`---\ndb-database:\n  name: Kunden\n${ROLLEN}---\n`);
  });

  it('CRLF bleibt erhalten', () => {
    const vorher =
      `---\ndb-database:\n  name: Kunden\n  users:\n    anna: leser\n${ROLLEN}---\n`.replace(
        /\n/g,
        '\r\n',
      );
    const e = steckbriefOhneZuordnung(vorher);
    pruefeOhneZuordnung(vorher, e);
    expect(e.text).toBe(`---\ndb-database:\n  name: Kunden\n${ROLLEN}---\n`.replace(/\n/g, '\r\n'));
  });

  it('ein führendes BOM bleibt erhalten', () => {
    const vorher = `\uFEFF---\ndb-database:\n  users:\n    anna: leser\n  name: Kunden\n---\n`;
    const e = steckbriefOhneZuordnung(vorher);
    pruefeOhneZuordnung(vorher, e);
    expect(e.text).toBe('\uFEFF---\ndb-database:\n  name: Kunden\n---\n');
  });

  it('ein tieferes users in einem anderen Unter-Behälter bleibt stehen', () => {
    const vorher =
      '---\ndb-database:\n  name: Kunden\n  extra:\n    users: bleibt\n  users:\n    anna: leser\n---\n';
    const e = steckbriefOhneZuordnung(vorher);
    pruefeOhneZuordnung(vorher, e);
    expect(e.text).toBe('---\ndb-database:\n  name: Kunden\n  extra:\n    users: bleibt\n---\n');
  });

  it('ein users der obersten Ebene außerhalb des Behälters bleibt stehen', () => {
    const vorher = '---\nusers: oben\ndb-database:\n  name: Kunden\n---\n';
    expect(steckbriefOhneZuordnung(vorher)).toEqual({ ok: true, text: vorher, entfernt: false });
  });

  it('ohne users: unverändert', () => {
    const vorher = `\uFEFF---\ndb-database:\n  name: Kunden\n${ROLLEN}---\n`;
    expect(steckbriefOhneZuordnung(vorher)).toEqual({ ok: true, text: vorher, entfernt: false });
  });

  it('Behälter in Fluss-Schreibweise mit users wird abgewiesen', () => {
    const vorher = '---\ndb-database: { name: Kunden, users: { anna: leser } }\n---\n';
    expect(steckbriefOhneZuordnung(vorher)).toMatchObject({ ok: false, code: 'behaelterInline' });
  });

  it('Behälter in Fluss-Schreibweise ohne users bleibt unverändert', () => {
    const vorher = '---\ndb-database: { name: Kunden }\n---\n';
    expect(steckbriefOhneZuordnung(vorher)).toEqual({ ok: true, text: vorher, entfernt: false });
  });

  it('kein Steckbrief', () => {
    expect(steckbriefOhneZuordnung('---\ndb-table:\n  fields: []\n---\n')).toMatchObject({
      ok: false,
      code: 'keinSteckbrief',
    });
    expect(steckbriefOhneZuordnung('Text')).toMatchObject({ ok: false, code: 'keinSteckbrief' });
  });

  it('users in Anführungszeichen wird nicht gefunden: Selbst-Prüfung weist ab', () => {
    const vorher = '---\ndb-database:\n  "users":\n    anna: leser\n---\n';
    expect(steckbriefOhneZuordnung(vorher)).toMatchObject({ ok: false, code: 'selbstpruefung' });
  });
});

describe('lesePaketAngaben', () => {
  it('liest Kennung und Stand', () => {
    const text = `---\ndb-database:\n  package:\n    id: ${ID}\n    revision: 4\n---\n`;
    expect(lesePaketAngaben(text)).toEqual({ id: ID, revision: 4 });
    expect(lesePaketAngaben(`\uFEFF${text}`.replace(/\n/g, '\r\n'))).toEqual({
      id: ID,
      revision: 4,
    });
  });

  it.each([
    ['ohne Unter-Behälter', '---\ndb-database:\n  name: X\n---\n'],
    ['Unter-Behälter ist kein Objekt', '---\ndb-database:\n  package: 5\n---\n'],
    [
      'Kennung in Großbuchstaben',
      `---\ndb-database:\n  package:\n    id: ${ID.toUpperCase()}\n    revision: 0\n---\n`,
    ],
    ['Kennung keine UUID', '---\ndb-database:\n  package:\n    id: abc\n    revision: -1\n---\n'],
    ['Stand nicht ganz', `---\ndb-database:\n  package:\n    id: 12\n    revision: 1.5\n---\n`],
    ['Stand als Text', `---\ndb-database:\n  package:\n    revision: "3"\n---\n`],
    ['kein Steckbrief', 'Text'],
  ])('%s ergibt null', (_, text) => {
    expect(lesePaketAngaben(text)).toEqual({ id: null, revision: null });
  });

  it('eine gültige Angabe neben einer ungültigen', () => {
    const text = `---\ndb-database:\n  package:\n    id: ${ID}\n    revision: 0\n---\n`;
    expect(lesePaketAngaben(text)).toEqual({ id: ID, revision: null });
  });
});

describe('schreibePaketAngaben', () => {
  // parseSteckbrief am Ergebnis liefert dieselben bekannten Angaben und keinen
  // neuen Hinweis; das Lesen liefert, was geschrieben wurde.
  function pruefeGeschrieben(vorher, ergebnis, angaben) {
    expect(ergebnis.ok).toBe(true);
    expect(steckbriefVon(ergebnis.text)).toEqual(steckbriefVon(vorher));
    expect(lesePaketAngaben(ergebnis.text)).toEqual(angaben);
  }

  it('legt den Unter-Behälter hinter der letzten Angabe an', () => {
    const vorher = `---\ndb-database:\n  name: Kunden\n${ROLLEN}title: x\n---\n\nText\n`;
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 1 });
    pruefeGeschrieben(vorher, e, { id: ID, revision: 1 });
    expect(e.text).toBe(
      `---\ndb-database:\n  name: Kunden\n${ROLLEN}  package:\n    id: ${ID}\n    revision: 1\ntitle: x\n---\n\nText\n`,
    );
    expect(e.angelegt).toBe(true);
  });

  it('zählt den Stand bei gleicher Kennung hoch und lässt den Rest Zeichen für Zeichen', () => {
    const vorher = `---\ndb-database:\n  package:\n    id: ${ID}\n    revision: 1\n  name: Kunden\n---\n`;
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 2 });
    pruefeGeschrieben(vorher, e, { id: ID, revision: 2 });
    expect(e.text).toBe(vorher.replace('revision: 1', 'revision: 2'));
    expect(e.angelegt).toBe(false);
  });

  it('ergänzt eine fehlende der zwei Angaben im Block', () => {
    const vorher = `---\ndb-database:\n  package:\n    id: ${ID}\n  name: Kunden\n---\n`;
    const e = schreibePaketAngaben(vorher, { id: ID2, revision: 3 });
    pruefeGeschrieben(vorher, e, { id: ID2, revision: 3 });
    expect(e.text).toBe(
      `---\ndb-database:\n  package:\n    id: ${ID2}\n    revision: 3\n  name: Kunden\n---\n`,
    );
  });

  it('ergänzt die Kennung, wenn nur der Stand dasteht', () => {
    const vorher = '---\ndb-database:\n  package:\n    revision: 7\n---\n';
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 8 });
    pruefeGeschrieben(vorher, e, { id: ID, revision: 8 });
    expect(e.text).toBe(`---\ndb-database:\n  package:\n    revision: 8\n    id: ${ID}\n---\n`);
  });

  it('ein leerer Unter-Behälter bekommt beide Angaben', () => {
    const vorher = '---\ndb-database:\n  package:\n  name: Kunden\n---\n';
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 1 });
    pruefeGeschrieben(vorher, e, { id: ID, revision: 1 });
    expect(e.text).toBe(
      `---\ndb-database:\n  package:\n    id: ${ID}\n    revision: 1\n  name: Kunden\n---\n`,
    );
  });

  it('ein Kommentar am Zeilenende und der Abstand des Autors bleiben', () => {
    const vorher = `---\ndb-database:\n  package:   # vom Programm\n    id:   ${ID}  # Kennung\n    revision: 5 # Stand\n---\n`;
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 6 });
    pruefeGeschrieben(vorher, e, { id: ID, revision: 6 });
    expect(e.text).toBe(vorher.replace('revision: 5 #', 'revision: 6 #'));
  });

  it('übernimmt die Einrückungs-Einheit des Behälters', () => {
    const vorher = '---\ndb-database:\n    name: Kunden\n---\n';
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 1 });
    pruefeGeschrieben(vorher, e, { id: ID, revision: 1 });
    expect(e.text).toBe(
      `---\ndb-database:\n    name: Kunden\n    package:\n        id: ${ID}\n        revision: 1\n---\n`,
    );
  });

  it('Tabulator-Einrückung ist kein lesbarer Dateikopf und wird abgewiesen', () => {
    const vorher = '---\ndb-database:\n\tname: Kunden\n---\n';
    expect(schreibePaketAngaben(vorher, { id: ID, revision: 1 })).toMatchObject({
      ok: false,
      code: 'kopfUnlesbar',
    });
  });

  it('CRLF bleibt erhalten', () => {
    const vorher = '---\r\ndb-database:\r\n  name: Kunden\r\n---\r\n';
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 1 });
    pruefeGeschrieben(vorher, e, { id: ID, revision: 1 });
    expect(e.text).toBe(
      `---\r\ndb-database:\r\n  name: Kunden\r\n  package:\r\n    id: ${ID}\r\n    revision: 1\r\n---\r\n`,
    );
  });

  it('ein führendes BOM bleibt erhalten', () => {
    const vorher = '\uFEFF---\ndb-database:\n  name: Kunden\n---\n';
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 1 });
    pruefeGeschrieben(vorher, e, { id: ID, revision: 1 });
    expect(e.text.startsWith('\uFEFF---\n')).toBe(true);
  });

  it('db-database ohne jede Angabe', () => {
    const vorher = '---\ndb-database:\n---\n';
    const e = schreibePaketAngaben(vorher, { id: ID, revision: 1 });
    expect(e.ok).toBe(true);
    expect(e.text).toBe(`---\ndb-database:\n  package:\n    id: ${ID}\n    revision: 1\n---\n`);
    expect(lesePaketAngaben(e.text)).toEqual({ id: ID, revision: 1 });
    expect(steckbriefVon(e.text).hints).toEqual([]);
  });

  it.each([
    ['db-database in Fluss-Schreibweise', '---\ndb-database: { name: Kunden }\n---\n'],
    [
      'package in Fluss-Schreibweise',
      `---\ndb-database:\n  package: { id: ${ID}, revision: 1 }\n---\n`,
    ],
  ])('%s wird abgewiesen', (_, vorher) => {
    expect(schreibePaketAngaben(vorher, { id: ID, revision: 2 })).toMatchObject({
      ok: false,
      code: 'behaelterInline',
    });
  });

  it('kein Steckbrief', () => {
    expect(schreibePaketAngaben('---\ndb-table:\n---\n', { id: ID, revision: 1 })).toMatchObject({
      ok: false,
      code: 'keinSteckbrief',
    });
  });

  it.each([
    ['ungültige Kennung', { id: 'abc', revision: 1 }],
    ['Kennung in Großbuchstaben', { id: ID.toUpperCase(), revision: 1 }],
    ['Stand 0', { id: ID, revision: 0 }],
    ['negativer Stand', { id: ID, revision: -3 }],
    ['nicht ganzer Stand', { id: ID, revision: 1.5 }],
    ['Stand als Text', { id: ID, revision: '2' }],
    ['unsicher großer Stand', { id: ID, revision: 2 ** 53 }],
    ['keine Angaben', undefined],
  ])('%s: eingabe', (_, angaben) => {
    const vorher = '---\ndb-database:\n  name: Kunden\n---\n';
    expect(schreibePaketAngaben(vorher, angaben)).toMatchObject({ ok: false, code: 'eingabe' });
  });

  it('Rundlauf: Schreiben, Lesen, erneut Schreiben', () => {
    const vorher = `---\ndb-database:\n  name: Kunden\n${ROLLEN}---\n`;
    const erst = schreibePaketAngaben(vorher, { id: ID, revision: 1 });
    expect(lesePaketAngaben(erst.text)).toEqual({ id: ID, revision: 1 });
    const zweit = schreibePaketAngaben(erst.text, { id: ID, revision: 2 });
    expect(zweit.angelegt).toBe(false);
    expect(lesePaketAngaben(zweit.text)).toEqual({ id: ID, revision: 2 });
    expect(zweit.text).toBe(erst.text.replace('revision: 1', 'revision: 2'));
  });
});

describe('Konstanten und Fehler-Katalog', () => {
  it('die Namen stehen an einer Stelle', () => {
    expect([USERS_KEY, PAKET_KEY, PAKET_ID_KEY, PAKET_REVISION_KEY]).toEqual([
      'users',
      'package',
      'id',
      'revision',
    ]);
  });

  it('der Fehler-Katalog ist geschlossen', () => {
    expect(FEHLER_CODES).toEqual([
      'eingabe',
      'kopfUnlesbar',
      'keinSteckbrief',
      'behaelterZeile',
      'behaelterInline',
      'selbstpruefung',
    ]);
  });

  it('wirft nie', () => {
    for (const eingang of [undefined, null, 0, {}, '---', '---\n---\n']) {
      expect(() => steckbriefOhneZuordnung(eingang)).not.toThrow();
      expect(() => lesePaketAngaben(eingang)).not.toThrow();
      expect(() => schreibePaketAngaben(eingang, { id: ID, revision: 1 })).not.toThrow();
    }
  });
});
