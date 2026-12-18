// 4T-002774 (Epic 3E-000269, Entwurf E6, E9): Masken und Abfrage-Dateien in der
// Aktualisierung eines eingelesenen Pakets, an echten Bereichen im Dateisystem.
//
// Grundlage jedes Falls: ein Bereich nach dem Einlesen der Fassung 1 mit der
// Tabelle «Buecher», der Maske «Masken/Buecher-Maske.md», der Abfrage
// «Abfragen/Alle.md» und der Merk-Datei in der Fassung 3, die alle drei Dateien
// mit ihren Prüfsummen führt. Die Lieferung der Fassung 2 bringt dieselben
// Schritte und neue Fassungen von Maske und Abfrage.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeSchemaAuftrag, SCHEMA_CODES } from '../../src/main/database/schema-auftrag.js';
import { erzeugePaketAktualisierung } from '../../src/main/database/paket-aktualisieren.js';
import { EINLESE_CODES, sha256 } from '../../src/main/database/paket-einlesen-plan.js';
import { DATEI_CODES } from '../../src/main/database/paket-aktualisieren-dateien.js';
import { trageSchemaSchrittEin } from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { frischerDateizugriff } from '../../src/main/documents/frisch-lesen.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';

const KONFIG = { leseKonfig: async () => undefined };
const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });
const KENNUNG = 'P-1';
const MERK = 'Area_Package.mdda';
const MASKE = 'Masken/Buecher-Maske.md';
const ABFRAGE = 'Abfragen/Alle.md';

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs)
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  tmpDirs = [];
});

const lies = (p) => fs.readFileSync(p, 'utf8');
const schreibe = (p, text) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text, 'utf8');
  return p;
};
const kopie = (w) => JSON.parse(JSON.stringify(w));
const pruefsumme = (text) => sha256(Buffer.from(text, 'utf8'));

const maskeText = (titel, tabelle = 'Buecher') =>
  ['---', 'db-form:', `  table: ${tabelle}`, '---', `# ${titel}`, ''].join('\n');
const abfrageText = (titel) =>
  ['---', 'db-query:', '  from: Buecher', '---', `# ${titel}`, ''].join('\n');

const MASKE_1 = maskeText('Maske 1');
const MASKE_2 = maskeText('Maske 2');
const ABFRAGE_1 = abfrageText('Alle 1');
const ABFRAGE_2 = abfrageText('Alle 2');

// --- Fassung 1 ----------------------------------------------------------------------------

const SCHRITTE = [
  { n: 1, op: 'addField', field: { name: 'title', type: 'string' }, after: null },
  { n: 2, op: 'addField', field: { name: 'pages', type: 'number' }, after: 'title' },
];
const FELDER = [
  { name: 'title', type: 'string', label: 'Titel' },
  { name: 'pages', type: 'number' },
];
const behaelter = (mehr = {}) => ({
  key: 'title',
  display: 'title',
  fields: kopie(FELDER),
  schemaSteps: kopie(SCHRITTE),
  ...mehr,
});
const ROLLEN = { roles: { leser: { read: ['Buecher'] } }, defaultRole: 'leser' };

// Die Kopf-Datei, wie das Einlesen sie hinterlässt; `form` setzt die Angabe.
function buecherText({ form } = {}) {
  return [
    '---',
    'db-table:',
    '  key: title',
    '  display: title',
    ...(form ? [`  form: ${form}`] : []),
    '  fields:',
    '    - name: title',
    '      label: Titel',
    '      type: string',
    '      origin: package',
    '    - name: pages',
    '      type: number',
    '      origin: package',
    '  lastId: 1',
    '  schemaSteps:',
    ...SCHRITTE.flatMap((s) => [
      `    - n: ${s.n}`,
      '      op: addField',
      '      field:',
      `        name: ${s.field.name}`,
      `        type: ${s.field.type}`,
      `      after: ${s.after === null ? 'null' : s.after}`,
      `      package: ${KENNUNG}`,
      `      packageStep: ${s.n}`,
    ]),
    '---',
    '# Buecher',
    '',
  ].join('\n');
}

function merkInhalt() {
  return {
    schemaVersion: 3,
    package: { id: KENNUNG, revision: 1, name: 'Bibliothek', version: '1.0' },
    importedAt: '2026-11-02T10:00:00Z',
    transaction: '1',
    files: [
      { path: 'Buecher.md', sha256: 'a'.repeat(64) },
      { path: MASKE, sha256: pruefsumme(MASKE_1) },
      { path: ABFRAGE, sha256: pruefsumme(ABFRAGE_1) },
    ],
    tables: {
      Buecher: {
        storage: 'table',
        definition: behaelter(),
        localStep: 2,
        fields: FELDER.map((f, k) => ({
          row: k + 1,
          package: f.name,
          local: f.name,
          state: 'linked',
          touched: [],
        })),
        orderTouched: false,
        declined: [],
      },
    },
    ...kopie(ROLLEN),
  };
}

// Der Bereich des Empfängers; `maske` und `abfrage` sind sein Stand, null: fehlt.
function bereich({ maske = MASKE_1, abfrage = ABFRAGE_1, kopf = {} } = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-dateien-'));
  tmpDirs.push(wurzel);
  const b = {
    wurzel,
    buecher: schreibe(path.join(wurzel, 'Buecher.md'), buecherText(kopf)),
    merk: schreibe(path.join(wurzel, MERK), `${JSON.stringify(merkInhalt(), null, 2)}\n`),
    pfad: (rel) => path.join(wurzel, ...rel.split('/')),
  };
  if (maske !== null) schreibe(b.pfad(MASKE), maske);
  if (abfrage !== null) schreibe(b.pfad(ABFRAGE), abfrage);
  return b;
}

// Die Lieferung; `dateien` sind die gelieferten Masken und Abfragen.
function lieferung({
  revision = 2,
  dateien = [
    { pfad: MASKE, text: MASKE_2 },
    { pfad: ABFRAGE, text: ABFRAGE_2 },
  ],
  mehr = {},
} = {}) {
  return {
    beschreibung: {
      id: KENNUNG,
      revision,
      name: 'Bibliothek',
      version: `${revision}.0`,
      created: '2026-11-20T10:00:00Z',
      files: [
        { path: 'Buecher.md', sha256: 'd'.repeat(64) },
        ...dateien.map((d) => ({ path: d.pfad, sha256: pruefsumme(d.text) })),
      ],
    },
    tabellen: { Buecher: { storage: 'table', behaelter: behaelter(mehr) } },
    dateien,
  };
}

// --- Strecke ------------------------------------------------------------------------------

// Die Sicht über alle Markdown-Dateien des Bereichs, samt Unterordnern.
function sicht(wurzel) {
  const pfade = [];
  const gehe = (ordner) => {
    for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
      const p = path.join(ordner, e.name);
      if (e.isDirectory()) gehe(p);
      else if (e.name.endsWith('.md')) pfade.push(p);
    }
  };
  gehe(wurzel);
  const marke = (p) => {
    const text = lies(p);
    for (const [schluessel, art] of [
      ['db-table:', 'table'],
      ['db-database:', 'database'],
      ['db-form:', 'form'],
      ['db-query:', 'query'],
    ])
      if (text.includes(schluessel)) return [art];
    return [];
  };
  return {
    files: new Map(pfade.map((p) => [p, {}])),
    dbKindsPerFile: new Map(pfade.map((p) => [p, marke(p)])),
  };
}

function strecke(wurzel, deps = {}) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  const echt = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => echt.laeuft(v),
  });
  const schema = erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: echt,
    wiederanlauf,
    erweiterungAktiv: () => true,
    rechteFuer: ALLE_RECHTE,
    ungespeichert: () => false,
    tabellenSicht: () => ({ status: 'ready', sicht: sicht(wurzel) }),
    trageSchrittEin: trageSchemaSchrittEin,
    jetzt: () => '2026-11-26T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
    warteAbstaende: [],
    ...deps,
  });
  return erzeugePaketAktualisierung({ schemaAuftrag: schema });
}

async function aktualisiere(b, l, wahl, deps) {
  const a = strecke(b.wurzel, deps);
  const v = await a.vorschau(b.wurzel, { lieferung: l, wahl });
  expect(v.ok, JSON.stringify(v)).toBe(true);
  const ergebnis = await a.wende(b.wurzel, { lieferung: l, signatur: v.signatur, wahl });
  expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
  return { vorschau: v, ergebnis };
}

async function belegeVon(pfad) {
  if (!fs.existsSync(belegPfadFuer(pfad))) return [];
  return (await leseBelegDatei(pfad)).belege.map(deuteDefinitionsBeleg);
}

const kopfDaten = (b) => extractFrontmatter(lies(b.buecher)).data['db-table'];
const ausgang = (ergebnis, pfad) => ergebnis.paketDateien.find((d) => d.pfad === pfad);
const stand = (b) => [b.buecher, b.merk, b.pfad(MASKE), b.pfad(ABFRAGE)].map(lies);

// --- Ausgänge der Tafel E6 ----------------------------------------------------------------

describe('Ausgänge je Masken- und Abfrage-Datei (4T-002774, E6)', () => {
  it('ersetzt unverändert gelassene Dateien und führt die neuen Prüfsummen', async () => {
    const b = bereich();
    const { vorschau, ergebnis } = await aktualisiere(b, lieferung());
    expect(vorschau.paketDateien).toEqual([
      { pfad: MASKE, ausgang: 'replaced' },
      { pfad: ABFRAGE, ausgang: 'replaced' },
    ]);
    expect(ergebnis.paketDateien).toEqual(vorschau.paketDateien);
    expect(lies(b.pfad(MASKE))).toBe(MASKE_2);
    expect(lies(b.pfad(ABFRAGE))).toBe(ABFRAGE_2);
    expect(ergebnis.standardMasken).toEqual([]);
    expect(kopfDaten(b).form).toBeUndefined();
    const merk = JSON.parse(lies(b.merk));
    expect(merk.files).toContainEqual({ path: MASKE, sha256: pruefsumme(MASKE_2) });
  });

  it('meldet eine Datei, die beim Empfänger schon in der neuen Fassung liegt', async () => {
    const b = bereich({ maske: MASKE_2 });
    const { ergebnis } = await aktualisiere(b, lieferung());
    expect(ausgang(ergebnis, MASKE)).toEqual({ pfad: MASKE, ausgang: 'same' });
    expect(lies(b.pfad(MASKE))).toBe(MASKE_2);
    expect(fs.existsSync(b.pfad('Masken/Buecher-Maske-1.md'))).toBe(false);
  });

  it('legt eine fehlende Datei nicht wieder an', async () => {
    const b = bereich({ abfrage: null });
    const { ergebnis } = await aktualisiere(b, lieferung());
    expect(ausgang(ergebnis, ABFRAGE)).toEqual({ pfad: ABFRAGE, ausgang: 'missing' });
    expect(fs.existsSync(b.pfad(ABFRAGE))).toBe(false);
  });

  it('lässt eine nicht mehr gelieferte Datei als eigene des Empfängers stehen', async () => {
    const b = bereich();
    const { ergebnis } = await aktualisiere(
      b,
      lieferung({ dateien: [{ pfad: MASKE, text: MASKE_2 }] }),
    );
    expect(ausgang(ergebnis, ABFRAGE)).toEqual({ pfad: ABFRAGE, ausgang: 'removedByCreator' });
    expect(lies(b.pfad(ABFRAGE))).toBe(ABFRAGE_1);
  });

  // 3E-000269 (Review): Die Merk-Datei ist von Hand änderbar; ein Eintrag, dessen
  // Pfad aus dem Bereich hinausführt, wird weder gelesen noch gemeldet.
  it('übergeht einen Eintrag der Merk-Datei, dessen Pfad aus dem Bereich hinausführt', async () => {
    const b = bereich();
    const aussen = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-aussen-'));
    tmpDirs.push(aussen);
    const draussen = schreibe(path.join(aussen, 'Alle.md'), ABFRAGE_1);
    const relativ = path.relative(b.wurzel, draussen).split(path.sep);
    expect(relativ[0]).toBe('..');
    // Der zweite Eintrag führt mit Gegenschrägstrichen hinaus; unter Windows sind
    // sie Trenner, und die Segment-Prüfung an Schrägstrichen sieht sie nicht.
    const merk = merkInhalt();
    for (const eintrag of [relativ.join('/'), ['Abfragen', '..', ...relativ].join('\\')])
      merk.files.push({ path: eintrag, sha256: pruefsumme(ABFRAGE_1) });
    schreibe(b.merk, `${JSON.stringify(merk, null, 2)}\n`);
    const { vorschau, ergebnis } = await aktualisiere(b, lieferung());
    for (const liste of [vorschau.paketDateien, ergebnis.paketDateien])
      expect(liste.map((d) => d.pfad)).toEqual([MASKE, ABFRAGE]);
    expect(lies(draussen)).toBe(ABFRAGE_1);
  });

  it('weist den Ort einer Tabelle ab, der aus dem Bereich hinausführt', async () => {
    const b = bereich();
    const aussen = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-aussen-'));
    tmpDirs.push(aussen);
    const draussen = schreibe(path.join(aussen, 'Buecher.md'), lies(b.buecher));
    const vorher = lies(draussen);
    const ordner = path.relative(b.wurzel, aussen).split(path.sep);
    expect(ordner[0]).toBe('..');
    // Nur unter Windows trennt der Gegenschrägstrich Ordner; unter Linux ist er
    // ein Zeichen des Namens, und der Pfad bliebe im Bereich.
    const orte = path.sep === '\\' ? [ordner.join('/'), ordner.join('\\')] : [ordner.join('/')];
    for (const ort of orte) {
      const merk = merkInhalt();
      merk.tables.Buecher.path = `${ort}/Buecher.md`;
      schreibe(b.merk, `${JSON.stringify(merk, null, 2)}\n`);
      const a = strecke(b.wurzel);
      const abweisung = { ok: false, code: 'schemaTabelleUnbekannt' };
      const l = lieferung();
      expect(await a.vorschau(b.wurzel, { lieferung: l })).toMatchObject(abweisung);
      // Auch ohne Vorschau gerufen schreibt das Anwenden nichts.
      expect(await a.wende(b.wurzel, { lieferung: l, signatur: 'x' })).toMatchObject(abweisung);
    }
    expect(lies(draussen)).toBe(vorher);
  });

  it('legt eine neue Datei samt fehlender Ordner an ihrem Pfad an', async () => {
    const b = bereich();
    const neu = { pfad: 'Neu/Tief/Zweite.md', text: maskeText('Zweite') };
    const { ergebnis } = await aktualisiere(b, lieferung({ dateien: [neu] }));
    expect(ausgang(ergebnis, neu.pfad)).toEqual({ pfad: neu.pfad, ausgang: 'created' });
    expect(lies(b.pfad(neu.pfad))).toBe(neu.text);
    // Ohne Kopie keine Festschreibung der Standard-Maske.
    expect(ergebnis.standardMasken).toEqual([]);
    expect(kopfDaten(b).form).toBeUndefined();
  });

  it('legt eine neue Datei neben eine gleichnamige des Empfängers, mit dem ersten freien Namen', async () => {
    const b = bereich();
    const eigene = maskeText('Eigene', 'Fremd');
    schreibe(b.pfad('Masken/Neue.md'), eigene);
    schreibe(b.pfad('Masken/Neue-1.md'), eigene);
    const neu = { pfad: 'Masken/Neue.md', text: maskeText('Neue', 'Fremd') };
    const { ergebnis } = await aktualisiere(b, lieferung({ dateien: [neu] }));
    expect(ausgang(ergebnis, neu.pfad)).toEqual({
      pfad: neu.pfad,
      ausgang: 'copyBeside',
      kopie: 'Masken/Neue-2.md',
    });
    expect(lies(b.pfad('Masken/Neue.md'))).toBe(eigene);
    expect(lies(b.pfad('Masken/Neue-2.md'))).toBe(neu.text);
    // Eine Maske einer unbekannten Tabelle schreibt keine Standard-Maske fest.
    expect(ergebnis.standardMasken).toEqual([]);
  });
});

// --- Wahl und Standard-Maske --------------------------------------------------------------

describe('Wahl bei selbst geänderter Datei und Standard-Maske (4T-002774, Punkt 66)', () => {
  const EIGENE = maskeText('Meine Maske');

  it('nimmt ohne Wahl die neue Fassung, legt die eigene daneben und schreibt die Standard-Maske fest', async () => {
    const b = bereich({ maske: EIGENE });
    const { vorschau, ergebnis } = await aktualisiere(b, lieferung());
    const erwartet = {
      pfad: MASKE,
      ausgang: 'choice',
      kopie: 'Masken/Buecher-Maske-1.md',
      meldung: { wahlen: ['takeNew', 'keepMine'], vorgabe: 'takeNew', gewaehlt: 'takeNew' },
    };
    expect(ausgang(vorschau, MASKE)).toEqual(erwartet);
    expect(ausgang(ergebnis, MASKE)).toEqual(erwartet);
    expect(lies(b.pfad(MASKE))).toBe(MASKE_2);
    expect(lies(b.pfad('Masken/Buecher-Maske-1.md'))).toBe(EIGENE);
    // Die Kopie stünde nach Pfad vor der Maske und löste sie still ab.
    const standard = [{ tabelle: 'Buecher', maske: 'Masken/Buecher-Maske', grund: 'maskCopy' }];
    expect(vorschau.standardMasken).toEqual(standard);
    expect(ergebnis.standardMasken).toEqual(standard);
    expect(kopfDaten(b).form).toBe('Masken/Buecher-Maske');
    const belege = await belegeVon(b.buecher);
    expect(belege.map((x) => x.schritt)).toEqual([null]);
    expect(belege[0].vorgang).toBe(String(ergebnis.vorgang));
  });

  it('behält mit «meine behalten» die eigene Fassung und meldet die Datei beim nächsten Mal erneut', async () => {
    const b = bereich({ maske: EIGENE });
    const wahl = [{ datei: MASKE, wahl: 'keepMine' }];
    const { ergebnis } = await aktualisiere(b, lieferung(), wahl);
    expect(ausgang(ergebnis, MASKE)).toMatchObject({
      ausgang: 'choice',
      kopie: 'Masken/Buecher-Maske-1.md',
      meldung: { gewaehlt: 'keepMine' },
      erneutGemeldet: true,
    });
    expect(lies(b.pfad(MASKE))).toBe(EIGENE);
    expect(lies(b.pfad('Masken/Buecher-Maske-1.md'))).toBe(MASKE_2);
    expect(kopfDaten(b).form).toBe('Masken/Buecher-Maske');
    const v = await strecke(b.wurzel).vorschau(b.wurzel, { lieferung: lieferung({ revision: 3 }) });
    expect(v.ok, JSON.stringify(v)).toBe(true);
    expect(ausgang(v, MASKE)).toMatchObject({
      ausgang: 'choice',
      kopie: 'Masken/Buecher-Maske-2.md',
    });
  });

  it('schreibt nichts fest, wenn die Tabelle die Angabe «form» schon trägt', async () => {
    const b = bereich({ maske: EIGENE, kopf: { form: 'Masken/Buecher-Maske' } });
    const { ergebnis } = await aktualisiere(b, lieferung());
    expect(ausgang(ergebnis, MASKE).ausgang).toBe('choice');
    expect(ergebnis.standardMasken).toEqual([]);
    expect(await belegeVon(b.buecher)).toEqual([]);
  });

  it('lässt die festgeschriebene Standard-Maske bei späteren Aktualisierungen stehen', async () => {
    const b = bereich({ maske: EIGENE });
    await aktualisiere(b, lieferung());
    // Der Ersteller liefert weiter keine Angabe «form»: Sie bleibt.
    await aktualisiere(b, lieferung({ revision: 3 }));
    expect(kopfDaten(b).form).toBe('Masken/Buecher-Maske');
    // Liefert er später eine andere, steht sie zur Wahl, und ohne Wahl bleibt die eigene.
    const { vorschau } = await aktualisiere(
      b,
      lieferung({ revision: 4, mehr: { form: 'Masken/Andere' } }),
    );
    expect(vorschau.angaben.Buecher.tabelle).toContainEqual(
      expect.objectContaining({
        angabe: 'form',
        ausgang: 'choice',
        meldung: expect.objectContaining({ vorgabe: 'decline', gewaehlt: 'decline' }),
      }),
    );
    expect(kopfDaten(b).form).toBe('Masken/Buecher-Maske');
  });
});

// --- Abweisungen und Aufräumen ------------------------------------------------------------

describe('Abweisungen und Aufräumen der Dateien (4T-002774, E6, E9)', () => {
  it('weist ab, wenn sich eine Datei nach der Vorschau geändert hat', async () => {
    const b = bereich({ maske: maskeText('Meine Maske') });
    const a = strecke(b.wurzel);
    const l = lieferung();
    const v = await a.vorschau(b.wurzel, { lieferung: l });
    expect(v.ok, JSON.stringify(v)).toBe(true);
    schreibe(b.pfad(MASKE), maskeText('Noch einmal geändert'));
    const vorher = stand(b);
    const r = await a.wende(b.wurzel, { lieferung: l, signatur: v.signatur });
    expect(r).toMatchObject({ ok: false, code: EINLESE_CODES.standGeaendert });
    expect(stand(b)).toEqual(vorher);
    expect(fs.existsSync(b.pfad('Masken/Buecher-Maske-1.md'))).toBe(false);
  });

  it('entfernt nach einem gescheiterten Auftrag die selbst angelegten Ordner', async () => {
    const b = bereich();
    const vorher = stand(b);
    const fsp = {
      ...frischerDateizugriff,
      mkdir: async (p, o) => {
        if (path.basename(p) === 'Tief')
          throw Object.assign(new Error('verweigert'), { code: 'EACCES' });
        return frischerDateizugriff.mkdir(p, o);
      },
    };
    const a = strecke(b.wurzel, { fsp });
    const l = lieferung({ dateien: [{ pfad: 'Neu/Tief/Zweite.md', text: maskeText('Zweite') }] });
    const v = await a.vorschau(b.wurzel, { lieferung: l });
    expect(v.ok, JSON.stringify(v)).toBe(true);
    const r = await a.wende(b.wurzel, { lieferung: l, signatur: v.signatur });
    expect(r).toMatchObject({
      ok: false,
      code: DATEI_CODES.ordnerFehlgeschlagen,
      datei: 'Neu/Tief',
    });
    expect(fs.existsSync(b.pfad('Neu'))).toBe(false);
    expect(stand(b)).toEqual(vorher);
  });

  // Pfad der Datei und ihr Eintrag in der Beschreibung zusammen, damit allein der Pfad fehlt.
  const setzePfad = (l, pfad) => {
    l.dateien[0].pfad = pfad;
    l.beschreibung.files[1].path = pfad;
  };
  const falsch = [
    ['eine falsche Prüfsumme', (l) => (l.beschreibung.files[1].sha256 = 'b'.repeat(64))],
    ['eine Datei ohne Masken- oder Abfrage-Marke', (l) => (l.dateien[0].text = '# Nur Text\n')],
    ['einen Pfad mit Punkt-Segment', (l) => setzePfad(l, '../Draussen.md')],
    // Sicherheits-Review: Diese beiden fängt allein die volle Pfad-Prüfung.
    ['einen Ordner mit Punkt am Ende', (l) => setzePfad(l, 'Masken./Buecher-Maske.md')],
    ['einen Gerätenamen als Datei-Namen', (l) => setzePfad(l, 'Masken/CON.md')],
    ['einen Pfad mit Rückstrich', (l) => setzePfad(l, 'Masken\\Buecher-Maske.md')],
    ['einen doppelten Pfad', (l) => l.dateien.push({ ...l.dateien[0] })],
  ];
  for (const [name, verderbe] of falsch)
    it(`weist ${name} als Form-Fehler ab`, async () => {
      const b = bereich();
      const l = lieferung();
      verderbe(l);
      const v = await strecke(b.wurzel).vorschau(b.wurzel, { lieferung: l });
      expect(v).toMatchObject({ ok: false, code: SCHEMA_CODES.form });
    });

  it('weist eine Wahl je Datei mit unbekanntem Wert als Form-Fehler ab', async () => {
    const b = bereich();
    const wahl = [{ datei: MASKE, wahl: 'accept' }];
    const v = await strecke(b.wurzel).vorschau(b.wurzel, { lieferung: lieferung(), wahl });
    expect(v).toMatchObject({ ok: false, code: SCHEMA_CODES.form });
  });
});
