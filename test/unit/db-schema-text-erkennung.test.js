// 4T-002539 (Epic 3E-000267, F2 A, S11, O14): Prüffälle der Erkennung einer im
// Text geänderten Feld-Liste (`schema-text-erkennung.js`).
//
// Geprüft wird an zwei Text-Ständen derselben Tabellen-Datei, wie das Speichern
// sie dem Modul gibt: dem gespeicherten und dem neuen. Gegenstand sind die
// Arten in fester Reihenfolge samt ihren Schritt-Beschreibungen, das Umbenennen
// nach S11 und die Grenze «verschiebend» je Ablage-Form.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { erkenneTextAenderungen } = require('../../src/main/database/schema-text-erkennung.js');
const { trageSchemaSchrittEin } = require('../../src/main/database/schema-schritt-eintrag.js');

// Ein Dateikopf aus Feld-Einträgen (je eine Liste von Zeilen ohne Strich).
function tabelle(felder, { kartei = false, zusatz = [] } = {}) {
  const zeilen = ['---', 'db-table:'];
  if (kartei) zeilen.push('  storage: cards');
  zeilen.push('  lastId: 1', '  fields:');
  for (const feld of felder) {
    zeilen.push(`    - ${feld[0]}`);
    for (const angabe of feld.slice(1)) zeilen.push(`      ${angabe}`);
  }
  zeilen.push(...zusatz, '---', '', '# Library', '');
  if (!kartei)
    zeilen.push(
      '```perspective-records',
      '|- id="r-00001"',
      '| Solaris',
      '| Lem',
      '| 224',
      '```',
      '',
    );
  return zeilen.join('\n');
}

const TITLE = ['name: title', 'type: string'];
const AUTHOR = ['name: author', 'type: string'];
const PAGES = ['name: pages', 'type: number', 'label: Pages'];
const BASIS = [TITLE, AUTHOR, PAGES];

const arten = (e) => e.aenderungen.map((a) => a.art);

describe('Erkennung im Text: Tabellen-Form (4T-002539)', () => {
  it('erkennt eine geänderte Reihenfolge als Umsortieren mit voller Reihenfolge und als verschiebend', () => {
    const e = erkenneTextAenderungen(tabelle(BASIS), tabelle([TITLE, PAGES, AUTHOR]));
    expect(e).toMatchObject({ form: 'tabelle', verschiebend: true, sonstige: false });
    expect(e.aenderungen).toEqual([
      { art: 'moveField', angaben: { reihenfolge: ['title', 'pages', 'author'] } },
    ]);
  });

  it('nennt ein in der Mitte entferntes Feld verschiebend, ein am Ende entferntes nicht', () => {
    const mitte = erkenneTextAenderungen(tabelle(BASIS), tabelle([TITLE, PAGES]));
    expect(mitte.aenderungen).toEqual([{ art: 'deleteField', angaben: { feld: 'author' } }]);
    expect(mitte.verschiebend).toBe(true);
    const ende = erkenneTextAenderungen(tabelle(BASIS), tabelle([TITLE, AUTHOR]));
    expect(arten(ende)).toEqual(['deleteField']);
    expect(ende.verschiebend).toBe(false);
  });

  it('nennt ein in der Mitte eingefügtes Feld verschiebend, ein am Ende angefügtes nicht', () => {
    const isbn = ['name: isbn', 'type: string', 'label: ISBN'];
    const mitte = erkenneTextAenderungen(tabelle(BASIS), tabelle([TITLE, isbn, AUTHOR, PAGES]));
    expect(mitte.aenderungen).toEqual([
      {
        art: 'addField',
        angaben: {
          feld: { name: 'isbn', type: 'string', label: 'ISBN' },
          stelle: 1,
          nach: 'title',
        },
      },
    ]);
    expect(mitte.verschiebend).toBe(true);
    const ende = erkenneTextAenderungen(tabelle(BASIS), tabelle([...BASIS, isbn]));
    expect(ende.aenderungen[0].angaben).toMatchObject({ stelle: 3, nach: 'pages' });
    expect(ende.verschiebend).toBe(false);
  });

  it('S11: ein Name an derselben Stelle bei gleichem Typ ersetzt ist ein Umbenennen und verschiebt nichts', () => {
    const neu = tabelle([TITLE, ['name: writer', 'type: string'], PAGES]);
    const e = erkenneTextAenderungen(tabelle(BASIS), neu);
    expect(e.aenderungen).toEqual([
      { art: 'renameField', angaben: { feld: 'author', neu: 'writer' } },
    ]);
    expect(e).toMatchObject({ verschiebend: false, sonstige: false });
  });

  it('S11: ändert sich zugleich der Typ, gilt es als entfernt und hinzugefügt und als verschiebend', () => {
    const neu = tabelle([TITLE, ['name: writer', 'type: number'], PAGES]);
    const e = erkenneTextAenderungen(tabelle(BASIS), neu);
    expect(arten(e)).toEqual(['deleteField', 'addField']);
    expect(e.aenderungen[0].angaben).toEqual({ feld: 'author' });
    expect(e.aenderungen[1].angaben).toMatchObject({ stelle: 1, nach: 'title' });
    // Die Werte von «author» stünden sonst still unter «writer».
    expect(e.verschiebend).toBe(true);
  });

  it('nennt ein am Ende durch ein Feld anderen Typs ersetztes Feld verschiebend', () => {
    const neu = tabelle([TITLE, AUTHOR, ['name: note', 'type: string']]);
    const e = erkenneTextAenderungen(tabelle(BASIS), neu);
    expect(arten(e)).toEqual(['deleteField', 'addField']);
    expect(e.verschiebend).toBe(true);
  });

  it('S11: zwei verschwundene Namen sind kein Umbenennen', () => {
    const neu = tabelle([['name: titel', 'type: string'], ['name: autor', 'type: string'], PAGES]);
    expect(arten(erkenneTextAenderungen(tabelle(BASIS), neu))).toEqual([
      'deleteField',
      'deleteField',
      'addField',
      'addField',
    ]);
  });

  it('O14: ein Name, der sich nur in der Schreibung ändert, ist ein Umbenennen', () => {
    const neu = tabelle([TITLE, AUTHOR, ['name: Pages', 'type: number', 'label: Pages']]);
    const e = erkenneTextAenderungen(tabelle(BASIS), neu);
    expect(e.aenderungen).toEqual([
      { art: 'renameField', angaben: { feld: 'pages', neu: 'Pages' } },
    ]);
    expect(e.verschiebend).toBe(false);
  });

  it('erkennt Typ-Wechsel mit entfallenen Angaben und Ziel, und gesetzte Pflicht-Angabe', () => {
    const alt = tabelle([TITLE, [...AUTHOR, 'check: value != ""'], PAGES]);
    const neu = tabelle([
      [...TITLE, 'required: true'],
      ['name: author', 'type: record', 'options:', '  table: Authors'],
      PAGES,
    ]);
    const e = erkenneTextAenderungen(alt, neu);
    expect(e.aenderungen).toEqual([
      {
        art: 'changeType',
        angaben: {
          feld: 'author',
          alt: 'string',
          neu: 'record',
          ziel: 'Authors',
          entfallen: ['check'],
        },
      },
      { art: 'setRequired', angaben: { feld: 'title' } },
    ]);
    expect(e).toMatchObject({ verschiebend: false, sonstige: false });
  });

  it('hält die feste Reihenfolge der Arten ein und nennt Typ und Pflicht nach dem neuen Namen', () => {
    // title wird zu Title (Schreibung), author entfällt, pages rückt vor Title
    // und wechselt den Typ, isbn kommt hinzu, Title wird Pflicht-Angabe.
    const neu = tabelle([
      ['name: pages', 'type: string', 'label: Pages'],
      ['name: Title', 'type: string', 'required: true'],
      ['name: isbn', 'type: string'],
    ]);
    const e = erkenneTextAenderungen(tabelle(BASIS), neu);
    expect(arten(e)).toEqual([
      'renameField',
      'deleteField',
      'addField',
      'moveField',
      'changeType',
      'setRequired',
    ]);
    expect(e.aenderungen[4].angaben.feld).toBe('pages');
    expect(e.aenderungen[0].angaben).toEqual({ feld: 'title', neu: 'Title' });
    expect(e.aenderungen[3].angaben).toEqual({ reihenfolge: ['pages', 'Title', 'isbn'] });
    expect(e.aenderungen[5].angaben).toEqual({ feld: 'Title' });
    expect(e.verschiebend).toBe(true);
  });

  it('meldet eine geänderte Beschriftung und Angaben des Behälters als sonstige, ohne Verschiebung', () => {
    const label = tabelle([TITLE, AUTHOR, ['name: pages', 'type: number', 'label: Seiten']]);
    const e = erkenneTextAenderungen(tabelle(BASIS), label);
    expect(e).toMatchObject({ aenderungen: [], sonstige: true, verschiebend: false });
    const schluessel = erkenneTextAenderungen(
      tabelle(BASIS),
      tabelle(BASIS, { zusatz: ['  key: title'] }),
    );
    expect(schluessel).toMatchObject({ aenderungen: [], sonstige: true });
  });

  it('zählt Einrückung, Reihenfolge der Angaben, lastId und schemaSteps nicht', () => {
    const umgestellt = tabelle([TITLE, AUTHOR, ['type: number', 'label: "Pages"', 'name: pages']]);
    const mitSchritten = tabelle(BASIS, {
      zusatz: ['  schemaSteps:', '    - n: 1', '      op: setRequired', '      field: title'],
    });
    for (const neu of [
      umgestellt,
      mitSchritten,
      tabelle(BASIS).replace('lastId: 1', 'lastId: 7'),
    ]) {
      expect(erkenneTextAenderungen(tabelle(BASIS), neu)).toMatchObject({
        aenderungen: [],
        sonstige: false,
        verschiebend: false,
      });
    }
  });

  it('erkennt nichts ohne lesbare Tabellen-Definition auf beiden Seiten', () => {
    expect(erkenneTextAenderungen(null, tabelle(BASIS))).toBeNull();
    expect(erkenneTextAenderungen(tabelle(BASIS), '# Nur Text\n')).toBeNull();
    expect(erkenneTextAenderungen('---\ntitle: x\n---\n', tabelle(BASIS))).toBeNull();
    expect(erkenneTextAenderungen(tabelle(BASIS), '---\ndb-table: [\n---\n')).toBeNull();
    const doppelt = tabelle([TITLE, ['name: Title', 'type: string']]);
    expect(erkenneTextAenderungen(tabelle(BASIS), doppelt)).toBeNull();
  });
});

describe('Erkennung im Text: Kartei-Form (4T-002539)', () => {
  const NAME = ['name: name', 'type: string'];
  const BORN = ['name: born', 'type: number'];

  it('nennt ein Umbenennen verschiebend, weil die Werte der Karteikarten verwaisten', () => {
    const e = erkenneTextAenderungen(
      tabelle([NAME, BORN], { kartei: true }),
      tabelle([NAME, ['name: birthDate', 'type: number']], { kartei: true }),
    );
    expect(e).toMatchObject({ form: 'kartei', verschiebend: true });
    expect(e.aenderungen).toEqual([
      { art: 'renameField', angaben: { feld: 'born', neu: 'birthDate' } },
    ]);
  });

  it('nennt ein Umbenennen allein in der Schreibung nicht verschiebend (Lese-Regel ohne Schreibung)', () => {
    const e = erkenneTextAenderungen(
      tabelle([NAME, BORN], { kartei: true }),
      tabelle([NAME, ['name: Born', 'type: number']], { kartei: true }),
    );
    expect(arten(e)).toEqual(['renameField']);
    expect(e.verschiebend).toBe(false);
  });

  it('nennt Umsortieren, Einfügen in der Mitte und Entfernen nicht verschiebend', () => {
    const alt = tabelle([NAME, BORN, ['name: died', 'type: number']], { kartei: true });
    const varianten = [
      tabelle([BORN, NAME, ['name: died', 'type: number']], { kartei: true }),
      tabelle([NAME, ['name: city', 'type: string'], BORN, ['name: died', 'type: number']], {
        kartei: true,
      }),
      tabelle([NAME, ['name: died', 'type: number']], { kartei: true }),
    ];
    for (const neu of varianten) expect(erkenneTextAenderungen(alt, neu).verschiebend).toBe(false);
  });
});

describe('Erkennung im Text: Gestalt der Naht (4T-002539, S12)', () => {
  it('liefert Beschreibungen, die der Eintrag der Schema-Schritte annimmt', () => {
    const alt = tabelle(BASIS);
    const neu = tabelle([TITLE, PAGES, AUTHOR]);
    const [verschieben] = erkenneTextAenderungen(alt, neu).aenderungen;
    const eintrag = trageSchemaSchrittEin(neu, verschieben);
    expect(eintrag.ok).toBe(true);
    expect(eintrag.text).toContain('op: moveField');
    const umbenennen = erkenneTextAenderungen(
      alt,
      tabelle([TITLE, ['name: writer', 'type: string'], PAGES]),
    ).aenderungen[0];
    expect(trageSchemaSchrittEin(neu, umbenennen).text).toContain('from: author');
  });
});
