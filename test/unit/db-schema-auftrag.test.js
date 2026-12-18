// 4T-002534 (Epic 3E-000267, S1, S2, S3, S10, S12, F1 A): Der Ablauf des
// Schema-Auftrags — Sperre, Erlaubnis, Abweisung bei ungespeicherter Datei,
// Vorschau ohne Schreiben, ganz oder gar nicht und genau ein Definitions-Beleg.
//
// **Echte Sperr-Verwaltung, echte Klammer, echter Wiederanlauf, echtes
// Dateisystem** in Temp-Ordnern (Muster `db-record-auftrag-sperren.test.js`):
// Der Gegenstand ist die Sperre, und eine Attrappe prüfte sich selbst. Eine
// fremde Sperre entsteht über den echten Sperr-Speicher.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { SCHEMA_CODES, erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { PLAN_CODES } from '../../src/main/database/schema-auftrag-plan.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { ART_DATENSATZ, ART_DEFINITION, legeSperreAn } from '../../src/main/database/lock-store.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { durchschreibeDatei } from '../../src/main/documents/atomic-write.js';
import { ART_DEFINITION as BELEG_DEFINITION } from '../../src/shared/database/change-record.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { parseTableDefinition } from '../../src/shared/database/table-definition.js';

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  tmpDirs = [];
});

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schema-auftrag-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

const KONFIG = { leseKonfig: async () => undefined };
const ZEITPUNKT = '2026-11-04T10:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };

const TABELLE = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: title',
  '      type: string',
  '    - name: author',
  '      type: string',
  '    - name: pages',
  '      type: number',
  '  lastId: 2',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| Lem',
  '| 204',
  '|- id="r-00002"',
  '| Erdsee',
  '| Le Guin',
  '| 180',
  '```',
  '',
].join('\n');

function lege(wurzel, rel = 'Buecher.md', text = TABELLE) {
  const pfad = path.join(wurzel, rel);
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

const lies = (pfad) => fs.readFileSync(pfad, 'utf8');
const namen = (text) =>
  parseTableDefinition(extractFrontmatter(text).data).fields.map((f) => f.name);

function sperrDateien(wurzel) {
  try {
    return fs
      .readdirSync(path.join(wurzel, DEFAULT_LOCK_FOLDER_NAME))
      .filter((n) => n.endsWith('.lock'));
  } catch {
    return [];
  }
}

const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });

function auftrag(o = {}) {
  const verwaltung = o.verwaltung || erzeugeSperrVerwaltung({ ...KONFIG });
  const klammer = erzeugeAbsichtsProtokoll({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    ...o.klammer,
  });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => klammer.laeuft(v),
  });
  return {
    verwaltung,
    schema: erzeugeSchemaAuftrag({
      sperrVerwaltung: verwaltung,
      absichtsProtokoll: klammer,
      wiederanlauf,
      erweiterungAktiv: () => true,
      rechteFuer: ALLE_RECHTE,
      ungespeichert: () => false,
      jetzt: () => ZEITPUNKT,
      herkunft: () => HERKUNFT,
      warteAbstaende: [],
      ...o.deps,
    }),
  };
}

const HINZU = { art: 'addField', name: 'isbn', typ: 'string', stelle: 1 };

async function fremdeSperre(wurzel, gegenstand) {
  const angelegt = await legeSperreAn(
    wurzel,
    gegenstand,
    { marke: 'fremd', pid: 999999 },
    {
      ...KONFIG,
      herkunft: () => ({ benutzer: 'bert', rechner: 'FREMD-PC' }),
      jetzt: () => new Date().toISOString().slice(0, 19) + 'Z',
    },
  );
  expect(angelegt.gehalten).toBe(true);
}

describe('Schema-Auftrag: Ausführung (4T-002534, AK2, AK6)', () => {
  it('AK6 schreibt Definition und Datensätze und genau einen Definitions-Beleg', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const ergebnis = await auftrag().schema.fuehreAus(wurzel, {
      tabelle: 'Buecher.md',
      schritt: HINZU,
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(namen(lies(pfad))).toEqual(['title', 'isbn', 'author', 'pages']);
    expect(lies(pfad)).toContain('|- id="r-00001"\n| Solaris\n|\n| Lem\n| 204');
    const belege = (await leseBelegDatei(pfad)).belege;
    expect(belege).toHaveLength(1);
    expect(belege[0].art).toBe(BELEG_DEFINITION);
    const gedeutet = deuteDefinitionsBeleg(belege[0]);
    expect(gedeutet).toMatchObject({ benutzer: 'anna', datensaetze: 2, vorgaben: null });
    expect(gedeutet.eintraege.map((e) => e.name)).toContain('isbn');
    expect(ergebnis).toMatchObject({ datensaetze: 2, geschriebeneDatensaetze: 2, vorgaben: 0 });
    expect(sperrDateien(wurzel)).toEqual([]);
  });

  it('AK3 nennt einen übernommenen Vorgabewert im Beleg', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const ergebnis = await auftrag().schema.fuehreAus(wurzel, {
      tabelle: 'Buecher.md',
      schritt: { ...HINZU, vorgabe: 'offen' },
      vorgabeUebernehmen: true,
    });
    expect(ergebnis.ok).toBe(true);
    const [beleg] = (await leseBelegDatei(pfad)).belege;
    expect(deuteDefinitionsBeleg(beleg).vorgaben).toBe(2);
  });

  it('S12 übergibt die Schritt-Beschreibung an die Naht des Schema-Schritts', async () => {
    const wurzel = bereich();
    lege(wurzel);
    const naht = vi.fn((text) => text);
    const ergebnis = await auftrag({ deps: { trageSchrittEin: naht } }).schema.fuehreAus(wurzel, {
      tabelle: 'Buecher.md',
      schritt: { art: 'moveField', name: 'pages', richtung: 'up' },
    });
    expect(ergebnis.ok).toBe(true);
    expect(naht).toHaveBeenCalledTimes(1);
    expect(naht.mock.calls[0][1]).toEqual({
      art: 'moveField',
      angaben: { feld: 'pages', richtung: 'up', von: 2 },
    });
  });
});

// 4T-002541 (M5, M3): Die Übernahme des Vorgabewerts in der Schritt-Beschreibung
// und die Form des Mehr-Schritt-Auftrags.
describe('Schema-Auftrag: Vorgabewert-Übernahme und Mehr-Schritt-Auftrag (4T-002541)', () => {
  it('M5 nennt die tatsächliche Übernahme in der Beschreibung an der Naht', async () => {
    for (const [vorgabeUebernehmen, erwartet] of [
      [true, true],
      [false, undefined],
    ]) {
      const wurzel = bereich();
      lege(wurzel);
      const naht = vi.fn((text) => text);
      const ergebnis = await auftrag({ deps: { trageSchrittEin: naht } }).schema.fuehreAus(wurzel, {
        tabelle: 'Buecher.md',
        schritt: { ...HINZU, vorgabe: 'offen' },
        vorgabeUebernehmen,
      });
      expect(ergebnis.ok).toBe(true);
      expect(naht.mock.calls[0][1].angaben.vorgabeUebernommen).toBe(erwartet);
    }
  });

  it('M3 weist einen Mehr-Schritt-Auftrag ohne Planer ab und schreibt nichts', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const { schema } = auftrag();
    for (const a of [{ tabelle: 'Buecher.md' }, { tabelle: 'Buecher.md', schritt: HINZU }, null])
      expect(await schema.fuehreSchritteAus(wurzel, a)).toMatchObject({
        ok: false,
        code: SCHEMA_CODES.form,
      });
    // Ein Planer, der abweist, kommt mit seiner Abweisung zurück; nichts ist geschrieben.
    const abweisung = { ok: false, code: 'migrationVoraussetzung', schritt: 2 };
    expect(
      await schema.fuehreSchritteAus(wurzel, { tabelle: 'Buecher.md', plane: () => abweisung }),
    ).toEqual(abweisung);
    expect(lies(pfad)).toBe(TABELLE);
    expect(fs.existsSync(belegPfadFuer(pfad))).toBe(false);
    expect(sperrDateien(wurzel)).toEqual([]);
  });
});

describe('Schema-Auftrag: Vorschau (4T-002534, AK2, S10)', () => {
  it('AK2 nennt Zahl der Datensätze und Dateien und schreibt nichts', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const vorher = lies(pfad);
    const antwort = await auftrag().schema.vorschau(wurzel, {
      tabelle: 'Buecher.md',
      schritt: HINZU,
    });
    expect(antwort).toMatchObject({
      ok: true,
      datensaetze: 2,
      dateien: ['Buecher.md'],
      neuRegelwidrig: 0,
    });
    expect(lies(pfad)).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(pfad))).toBe(false);
    expect(sperrDateien(wurzel)).toEqual([]);
  });

  it('S10 weist einen nicht deutbaren Vorgabewert ab, bevor eine Vorschau entsteht', async () => {
    const wurzel = bereich();
    lege(wurzel);
    const antwort = await auftrag().schema.vorschau(wurzel, {
      tabelle: 'Buecher.md',
      schritt: { ...HINZU, typ: 'number', vorgabe: 'abc' },
    });
    // Ein nicht deutbarer Vorgabewert ist eine ungültige Angabe des Feldes.
    expect(antwort).toMatchObject({ ok: false, code: PLAN_CODES.feldUngueltig });
  });
});

describe('Schema-Auftrag: Abweisungen (4T-002534, AK5)', () => {
  it('AK5 weist ohne Erlaubnis «define» ab und schreibt nichts (fail-closed)', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const vorher = lies(pfad);
    const ohne = auftrag({
      deps: {
        rechteFuer: async () => ({
          status: 'ready',
          rolle: 'leser',
          rechte: { Buecher: { read: true } },
        }),
      },
    });
    expect(
      await ohne.schema.fuehreAus(wurzel, { tabelle: 'Buecher.md', schritt: HINZU }),
    ).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.nichtErlaubt,
      rolle: 'leser',
    });
    const unbestimmt = auftrag({ deps: { rechteFuer: async () => ({ status: 'unavailable' }) } });
    expect(
      await unbestimmt.schema.vorschau(wurzel, { tabelle: 'Buecher.md', schritt: HINZU }),
    ).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.rechteNichtBestimmbar,
    });
    const ohneNaht = auftrag({ deps: { rechteFuer: undefined } });
    expect(
      await ohneNaht.schema.fuehreAus(wurzel, { tabelle: 'Buecher.md', schritt: HINZU }),
    ).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.rechteNichtBestimmbar,
    });
    const erlaubt = auftrag({
      deps: {
        rechteFuer: async () => ({
          status: 'ready',
          rolle: 'autor',
          rechte: { buecher: { define: true } },
        }),
      },
    });
    expect(
      (await erlaubt.schema.vorschau(wurzel, { tabelle: 'Buecher.md', schritt: HINZU })).ok,
    ).toBe(true);
    expect(lies(pfad)).toBe(vorher);
  });

  it('AK5 beginnt nicht, solange jemand eine Datensatz-Sperre der Tabelle hält, und nennt ihn', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const vorher = lies(pfad);
    await fremdeSperre(wurzel, { art: ART_DATENSATZ, tabelle: 'Buecher.md', id: 'r-00002' });
    const ergebnis = await auftrag().schema.fuehreAus(wurzel, {
      tabelle: 'Buecher.md',
      schritt: HINZU,
    });
    expect(ergebnis).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.datensatzGesperrt,
      konflikt: { benutzer: 'bert', rechner: 'FREMD-PC' },
    });
    expect(ergebnis.konflikt.zeitpunkt).toMatch(/Z$/);
    expect(lies(pfad)).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(pfad))).toBe(false);
    // Allein die fremde Sperre bleibt liegen.
    expect(sperrDateien(wurzel)).toHaveLength(1);
  });

  it('AK5 weist ab, wenn die Definition schon gesperrt ist', async () => {
    const wurzel = bereich();
    lege(wurzel);
    await fremdeSperre(wurzel, { art: ART_DEFINITION, tabelle: 'Buecher.md' });
    expect(
      await auftrag().schema.fuehreAus(wurzel, { tabelle: 'Buecher.md', schritt: HINZU }),
    ).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.gesperrt,
      konflikt: { benutzer: 'bert', rechner: 'FREMD-PC' },
    });
  });

  it('AK5 führt bei ungespeicherter betroffener Datei nicht aus und nennt die Datei', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const vorher = lies(pfad);
    const offen = auftrag({ deps: { ungespeichert: (p) => p === pfad } });
    for (const weg of ['vorschau', 'fuehreAus']) {
      const antwort = await offen.schema[weg](wurzel, { tabelle: 'Buecher.md', schritt: HINZU });
      expect(antwort).toMatchObject({
        ok: false,
        code: SCHEMA_CODES.ungespeichert,
        dateien: [pfad],
      });
    }
    // Fehlt die Auskunft, gilt jede Datei als ungespeichert (fail-closed).
    const ohne = auftrag({ deps: { ungespeichert: undefined } });
    expect(
      (await ohne.schema.fuehreAus(wurzel, { tabelle: 'Buecher.md', schritt: HINZU })).code,
    ).toBe(SCHEMA_CODES.ungespeichert);
    expect(lies(pfad)).toBe(vorher);
  });

  it('AK5 weist im Aus-Zustand der Erweiterung ab', async () => {
    const wurzel = bereich();
    lege(wurzel);
    const aus = auftrag({ deps: { erweiterungAktiv: () => false } });
    for (const weg of ['vorschau', 'fuehreAus'])
      expect(
        await aus.schema[weg](wurzel, { tabelle: 'Buecher.md', schritt: HINZU }),
      ).toMatchObject({
        ok: false,
        code: SCHEMA_CODES.erweiterungAus,
      });
  });

  it('AK5 weist einen schon geführten Namen ab', async () => {
    const wurzel = bereich();
    lege(wurzel);
    expect(
      await auftrag().schema.vorschau(wurzel, {
        tabelle: 'Buecher.md',
        schritt: { ...HINZU, name: 'Title' },
      }),
    ).toMatchObject({ ok: false, code: PLAN_CODES.feldVorhanden, feld: 'Title' });
  });
});

describe('Schema-Auftrag: ganz oder gar nicht (4T-002534, AK6, S1)', () => {
  it('AK6 lässt bei einem Abbruch vor der Marke alle Dateien unberührt', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const vorher = lies(pfad);
    const gestoert = auftrag({
      klammer: {
        durchschreiben: async (p) => {
          if (!path.basename(p).startsWith('absicht-'))
            throw Object.assign(new Error('gestellt'), { code: 'EIO' });
          return durchschreibeDatei(p);
        },
      },
    });
    const ergebnis = await gestoert.schema.fuehreAus(wurzel, {
      tabelle: 'Buecher.md',
      schritt: HINZU,
    });
    expect(ergebnis.ok).toBe(false);
    expect(lies(pfad)).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(pfad))).toBe(false);
    expect(sperrDateien(wurzel)).toEqual([]);
  });
});

// 4T-002539 Teil B (E-D): Die Planung nimmt die Änderung des Text-Wegs als eine
// Änderung an: Umsortieren mit der vollen neuen Reihenfolge und Hinzufügen mit
// dem rohen Feld-Eintrag aus dem Text.
describe('Schema-Auftrag: Reihenfolge und roher Eintrag aus dem Text (4T-002539)', () => {
  it('ordnet mit der vollen Reihenfolge Definition und Zellen in einem Auftrag um', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const ergebnis = await auftrag().schema.fuehreAus(wurzel, {
      tabelle: 'Buecher.md',
      schritt: { art: 'moveField', reihenfolge: ['pages', 'title', 'author'] },
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(namen(lies(pfad))).toEqual(['pages', 'title', 'author']);
    expect(lies(pfad)).toContain('|- id="r-00001"\n| 204\n| Solaris\n| Lem\n');
    expect(ergebnis.beschreibung).toEqual({
      art: 'moveField',
      angaben: { reihenfolge: ['pages', 'title', 'author'] },
    });
  });

  it('weist eine unvollständige oder unveränderte Reihenfolge ab', async () => {
    const wurzel = bereich();
    lege(wurzel);
    const { schema } = auftrag();
    for (const reihenfolge of [
      ['title', 'author'],
      ['title', 'author', 'pages'],
      ['a', 'b', 'c'],
    ])
      expect(
        await schema.vorschau(wurzel, {
          tabelle: 'Buecher.md',
          schritt: { art: 'moveField', reihenfolge },
        }),
      ).toMatchObject({ ok: false, code: PLAN_CODES.schritt });
  });

  it('schreibt den rohen Eintrag mit seiner Liste vollständig in Block-Schreibweise', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const eintrag = { name: 'genre', type: 'string', values: ['Roman', 'Lyrik'], label: 'Genre' };
    const ergebnis = await auftrag().schema.fuehreAus(wurzel, {
      tabelle: 'Buecher.md',
      schritt: { art: 'addField', eintrag, stelle: 1 },
    });
    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(lies(pfad)).toContain(
      '    - name: genre\n      type: string\n      values:\n        - Roman\n        - Lyrik\n      label: Genre\n',
    );
    expect(extractFrontmatter(lies(pfad)).data['db-table'].fields[1]).toEqual(eintrag);
    expect(lies(pfad)).toContain('| Solaris\n|\n| Lem\n');
  });

  it('weist einen rohen Eintrag ab, dessen Name die Tabelle schon führt', async () => {
    const wurzel = bereich();
    lege(wurzel);
    expect(
      await auftrag().schema.vorschau(wurzel, {
        tabelle: 'Buecher.md',
        schritt: { art: 'addField', eintrag: { name: 'Title' }, stelle: 0 },
      }),
    ).toMatchObject({ ok: false, code: PLAN_CODES.feldVorhanden });
  });

  it('ersetzt den ungespeicherten Stand allein der genannten Datei', async () => {
    const wurzel = bereich();
    const pfad = lege(wurzel);
    const { schema } = auftrag({ deps: { ungespeichert: () => true } });
    const schritt = { art: 'moveField', reihenfolge: ['pages', 'title', 'author'] };
    expect(await schema.vorschau(wurzel, { tabelle: 'Buecher.md', schritt })).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.ungespeichert,
    });
    const vorschau = await schema.vorschau(
      wurzel,
      { tabelle: 'Buecher.md', schritt },
      { ersetzt: pfad },
    );
    expect(vorschau.ok).toBe(true);
    expect(namen(vorschau.kopfText)).toEqual(['pages', 'title', 'author']);
    expect(lies(pfad)).toBe(TABELLE);
  });
});
