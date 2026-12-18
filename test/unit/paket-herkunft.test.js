// 4T-002772 (Epic 3E-000269, E2 bis E4): die Herkunfts-Angabe `origin:
// package` an den Feldern einer eingelesenen Tabelle.
//
// Drei Teile. Der Leser übernimmt die Angabe und meldet einen unbekannten Wert
// als Hinweis (E2). Das Einlesen setzt sie in beiden Ablage-Formen und weist
// ab, wo sie sich nicht zeilenweise setzen lässt (E3). Und jeder Schreibweg der
// Definition erhält sie (E4): Kein Schreibweg wird dafür geändert, die Fälle
// halten den Erhalt fest, damit ein späterer Umbau ihn nicht still verliert.
import { describe, it, expect, afterEach } from 'vitest';

import {
  parseTableDefinition,
  DB_ORIGIN_KEY,
  DB_ORIGIN_PACKAGE,
} from '../../src/shared/database/table-definition.js';
import { extractFrontmatter, writeFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { schreibeHochwasserstand } from '../../src/shared/database/record-write.js';
import {
  SCHEMA_ARTEN,
  pruefeSchritt,
  aendereDefinitionsText,
} from '../../src/main/database/schema-auftrag-plan.js';
import { benenneDefinitionUm } from '../../src/main/database/schema-umbenennen-plan.js';
import {
  pruefeTypWechsel,
  wechsleTypImText,
} from '../../src/main/database/schema-typ-wechsel-plan.js';
import { setzePflichtImText } from '../../src/main/database/schema-pflicht-plan.js';
import { loescheFeldImText } from '../../src/main/database/schema-loeschen-plan.js';
import { erkenneTextAenderungen } from '../../src/main/database/schema-text-erkennung.js';
import { EINLESE_CODES as C } from '../../src/main/database/paket-einlesen-plan.js';
import {
  raeumeEinlesenAuf,
  steckbrief,
  aufbau,
  paket,
  fremdesPaket,
  liesEin,
  text,
  KENNUNG,
  ANDERE,
} from './paket-einlesen-aufbau.js';
import { LIBRARY_KOPF, PERSONEN_KOPF } from './paket-bereich-helfer.js';

// Eine eingelesene Tabelle: Jedes Feld trägt die Angabe.
const GELIEFERT = [
  '---',
  'title: Buecher',
  'db-table:',
  '  fields:',
  '    - name: title',
  '      origin: package',
  '      type: string',
  '    - name: author',
  '      origin: package',
  '      type: string',
  '    - name: pages',
  '      origin: package',
  '      type: number',
  '  lastId: 2',
  '---',
  '',
  '# Buecher',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| Lem',
  '| 224',
  '',
  '|- id="r-00002"',
  '| Dune',
  '| Herbert',
  '| 412',
  '```',
  '',
].join('\n');

function definition(textInhalt) {
  return parseTableDefinition(extractFrontmatter(textInhalt).data);
}

// Name und Herkunft je Feld, in der Reihenfolge der Definition.
function herkunft(textInhalt) {
  return definition(textInhalt).fields.map((f) => [f.name, f.origin]);
}

const P = DB_ORIGIN_PACKAGE;

// --- Leser (E2) ---------------------------------------------------------------------------

describe('Leser der Definition: die Angabe zur Herkunft (E2)', () => {
  it('übernimmt origin: package an das Feld; ein eigenes Feld trägt keine Angabe', () => {
    const def = definition(
      '---\ndb-table:\n  fields:\n    - name: a\n      origin: package\n    - name: b\n---\n',
    );
    expect(def.fields[0][DB_ORIGIN_KEY]).toBe(P);
    expect(DB_ORIGIN_KEY in def.fields[1]).toBe(false);
    expect(def.hints).toEqual([]);
  });

  it('ein anderer Wert gilt als lokal und ergibt den Hinweis herkunftUnbekannt, nicht abweisend', () => {
    const def = definition(
      '---\ndb-table:\n  fields:\n    - name: a\n      origin: lokal\n    - name: b\n---\n',
    );
    expect(def.fields.map((f) => f.name)).toEqual(['a', 'b']);
    expect(DB_ORIGIN_KEY in def.fields[0]).toBe(false);
    expect(def.hints).toHaveLength(1);
    expect(def.hints[0]).toMatchObject({ code: 'herkunftUnbekannt' });
  });
});

// --- Setzen beim Einlesen (E3) ------------------------------------------------------------

describe('Setzen der Herkunft beim Einlesen (E3)', () => {
  afterEach(() => raeumeEinlesenAuf());

  it('trägt in beiden Ablage-Formen jedes gelieferte Feld als geliefert', async () => {
    const a = await aufbau();
    const bericht = await liesEin(a, await paket());
    expect(bericht.ok).toBe(true);
    for (const tabelle of ['Library.md', 'Loans.md', 'Personen/Personen.md']) {
      const felder = herkunft(text(a.wurzel, tabelle));
      expect(felder.length).toBeGreaterThan(0);
      expect(felder.every(([, o]) => o === P)).toBe(true);
    }
  });

  it('weist eine Tabelle mit einem Feld-Eintrag in Fluss-Form mit herkunftNichtSetzbar ab', async () => {
    const a = await aufbau();
    const paketPfad = fremdesPaket([
      ['Library Database.md', steckbrief()],
      ['Liste.md', '---\ndb-table:\n  fields:\n    - {name: a, type: string}\n---\n\n# Liste\n'],
    ]);
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan).toMatchObject({ ok: false, code: C.herkunftNichtSetzbar, pfad: 'Liste.md' });
  });
});

// --- Schritte aus dem Paket (4T-002773, E2) -----------------------------------------------

describe('Kennung und Nummer des Pakets an den Schritten beim Einlesen (4T-002773, E2)', () => {
  afterEach(() => raeumeEinlesenAuf());
  const schritte = (textInhalt) => definition(textInhalt).schemaSteps;
  const SCHRITTE_LIBRARY = [
    '  schemaSteps:',
    '    - n: 1',
    '      op: setRequired',
    '      field: title',
    '    - n: 2',
    '      op: addField',
    '      field:',
    '        name: pages',
    '        type: number',
    '      after: title',
  ].join('\n');
  // Ein Schritt, den der Ersteller selbst aus einem anderen Paket hat.
  const SCHRITTE_PERSONEN = [
    '  schemaSteps:',
    '    - n: 1',
    '      op: setRequired',
    '      field: name',
    `      package: ${ANDERE}`,
    '      packageStep: 4',
  ].join('\n');

  it('trägt in beiden Ablage-Formen, auch geteilt, an jedem Schritt Kennung und Nummer des Pakets', async () => {
    const a = await aufbau();
    const paketPfad = await paket({
      'Library.md': LIBRARY_KOPF.replace('  key: title\n', `  key: title\n${SCHRITTE_LIBRARY}\n`),
      'Personen/Personen.md': PERSONEN_KOPF.replace(
        '  key: name\n',
        `  key: name\n${SCHRITTE_PERSONEN}\n`,
      ),
    });
    const bericht = await liesEin(a, paketPfad);
    expect(bericht.ok, JSON.stringify(bericht)).toBe(true);
    const library = text(a.wurzel, 'Library.md');
    expect(definition(library).schemaStand).toBe(2);
    expect(schritte(library).map((s) => [s.n, s.package, s.packageStep])).toEqual([
      [1, KENNUNG, 1],
      [2, KENNUNG, 2],
    ]);
    // Die Angaben eines anderen Pakets sind ersetzt: Für den Empfänger ist jeder
    // gelieferte Schritt einer dieses Pakets.
    expect(schritte(text(a.wurzel, 'Personen/Personen.md'))).toEqual([
      { n: 1, op: 'setRequired', field: 'name', package: KENNUNG, packageStep: 1 },
    ]);
    // Eine Tabelle ohne Schritte bleibt ohne.
    expect(definition(text(a.wurzel, 'Loans.md')).schemaSteps).toBeUndefined();
  });

  it('weist Schritte in Fluss-Schreibweise mit schritteNichtSetzbar ab', async () => {
    const a = await aufbau();
    const paketPfad = fremdesPaket([
      ['Library Database.md', steckbrief()],
      [
        'Liste.md',
        '---\ndb-table:\n  fields:\n    - name: a\n  schemaSteps: [{n: 1, op: setRequired, field: a}]\n---\n\n# Liste\n',
      ],
    ]);
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
    expect(plan).toMatchObject({ ok: false, code: C.schritteNichtSetzbar, pfad: 'Liste.md' });
  });
});

// --- Erhalt je Schreibweg (E4) ------------------------------------------------------------

describe('Erhalt der Herkunft über die Schreibwege der Definition (E4)', () => {
  const fields = definition(GELIEFERT).fields;

  function schemaSchritt(schritt) {
    const geprueft = pruefeSchritt(fields, schritt);
    expect(geprueft.ok).toBe(true);
    const namen = geprueft.neu.map((alt) => (alt < 0 ? geprueft.eintrag.name : fields[alt].name));
    const ergebnis = aendereDefinitionsText(GELIEFERT, schritt, geprueft, namen);
    expect(ergebnis.ok).toBe(true);
    return ergebnis.text;
  }

  it('Hinzufügen: die gelieferten Felder behalten die Angabe, das neue trägt keine', () => {
    const neu = schemaSchritt({
      art: SCHEMA_ARTEN.hinzufuegen,
      name: 'isbn',
      typ: 'string',
      stelle: 1,
    });
    expect(herkunft(neu)).toEqual([
      ['title', P],
      ['isbn', undefined],
      ['author', P],
      ['pages', P],
    ]);
  });

  it('Umsortieren: die Angabe reist mit ihrem Feld', () => {
    const neu = schemaSchritt({ art: SCHEMA_ARTEN.verschieben, name: 'pages', richtung: 'up' });
    expect(herkunft(neu)).toEqual([
      ['title', P],
      ['pages', P],
      ['author', P],
    ]);
  });

  it('Umbenennen: das umbenannte Feld behält die Angabe', () => {
    const um = benenneDefinitionUm(GELIEFERT, 'author', 'autor');
    expect(um.ok).toBe(true);
    expect(herkunft(um.text)).toEqual([
      ['title', P],
      ['autor', P],
      ['pages', P],
    ]);
  });

  it('Typ wechseln: origin entfällt nicht und bleibt stehen', () => {
    const g = pruefeTypWechsel(fields, { name: 'pages', typ: 'string' });
    expect(g.ok).toBe(true);
    const um = wechsleTypImText(GELIEFERT, g);
    expect(um.ok).toBe(true);
    expect(um.entfallen).not.toContain(DB_ORIGIN_KEY);
    expect(definition(um.text).fields[2]).toMatchObject({
      name: 'pages',
      type: 'string',
      origin: P,
    });
    expect(herkunft(um.text).every(([, o]) => o === P)).toBe(true);
  });

  it('Typ wechseln: origin auf der Strich-Zeile des Eintrags bleibt stehen', () => {
    const strich = GELIEFERT.replace(
      '    - name: pages\n      origin: package\n',
      '    - origin: package\n      name: pages\n',
    );
    expect(strich).not.toBe(GELIEFERT);
    const g = pruefeTypWechsel(definition(strich).fields, { name: 'pages', typ: 'string' });
    expect(g.ok).toBe(true);
    const um = wechsleTypImText(strich, g);
    expect(um.ok).toBe(true);
    expect(um.entfallen).not.toContain(DB_ORIGIN_KEY);
    expect(um.text).toContain('    - origin: package\n      name: pages\n      type: string\n');
    expect(herkunft(um.text)).toEqual([
      ['title', P],
      ['author', P],
      ['pages', P],
    ]);
  });

  it('Pflicht-Angabe setzen: die Angabe bleibt', () => {
    const um = setzePflichtImText(GELIEFERT, 'author');
    expect(um.ok).toBe(true);
    expect(definition(um.text).fields[1]).toMatchObject({
      name: 'author',
      required: true,
      origin: P,
    });
    expect(herkunft(um.text).every(([, o]) => o === P)).toBe(true);
  });

  it('Löschen: die übrigen Felder behalten die Angabe, der Eintrag geht samt Angabe', () => {
    const um = loescheFeldImText(GELIEFERT, 'author');
    expect(um.ok).toBe(true);
    expect(herkunft(um.text)).toEqual([
      ['title', P],
      ['pages', P],
    ]);
    expect(um.text.match(/origin: package/g)).toHaveLength(2);
  });

  it('Text-Weg: die Angabe gilt nicht als Änderung, eine Umbenennung im Text wird erkannt', () => {
    const neu = GELIEFERT.replace('    - name: author\n', '    - name: autor\n');
    const erkannt = erkenneTextAenderungen(GELIEFERT, neu);
    expect(erkannt).toMatchObject({ form: 'tabelle', sonstige: false });
    expect(erkannt.aenderungen.map((x) => x.art)).toEqual(['renameField']);
    expect(erkenneTextAenderungen(GELIEFERT, GELIEFERT).aenderungen).toEqual([]);
  });

  it('Fortschreiben des Zählers: die Angabe bleibt an jedem Feld', () => {
    const um = schreibeHochwasserstand(GELIEFERT, 7);
    expect(um.ok).toBe(true);
    expect(definition(um.text).lastId).toBe(7);
    expect(herkunft(um.text).every(([, o]) => o === P)).toBe(true);
  });

  it('Eigenschaften-Panel: ein anderer Schlüssel des Kopfs ändert sich, origin bleibt an jedem Feld', () => {
    const daten = extractFrontmatter(GELIEFERT).data;
    const um = writeFrontmatter(GELIEFERT, { ...daten, title: 'Bücher', tags: ['demo'] });
    expect(um.ok).toBe(true);
    expect(extractFrontmatter(um.text).data.title).toBe('Bücher');
    expect(herkunft(um.text).every(([, o]) => o === P)).toBe(true);
    expect(herkunft(um.text)).toHaveLength(3);
  });
});
