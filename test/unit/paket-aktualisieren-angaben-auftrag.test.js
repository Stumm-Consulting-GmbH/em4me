// 4T-002774 (Epic 3E-000269, Entwurf E4, E5, E7): Angaben ohne Schema-Schritt
// und Rollen in der Aktualisierung eines eingelesenen Pakets, an echten
// Bereichen im Dateisystem.
//
// Grundlage jedes Falls: ein Bereich nach dem Einlesen der Fassung 1 mit der
// Tabelle «Buecher» (zwei Felder mit `origin: package`, Schritte 1 und 2 des
// Pakets), dem Steckbrief «Bibliothek» und der Merk-Datei in der Fassung 3, die
// Behälter, Zuordnung und Rollen der Fassung 1 trägt. Die Lieferung der Fassung 2
// bringt dieselben Schritte; sie ändert allein Angaben und Rollen.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeSchemaAuftrag, SCHEMA_CODES } from '../../src/main/database/schema-auftrag.js';
import { erzeugePaketAktualisierung } from '../../src/main/database/paket-aktualisieren.js';
import { PLAN_CODES } from '../../src/main/database/schema-auftrag-plan.js';
import { EINLESE_CODES } from '../../src/main/database/paket-einlesen-plan.js';
import { trageSchemaSchrittEin } from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { deuteDefinitionsBeleg } from '../../src/main/database/definitions-beleg.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';

const KONFIG = { leseKonfig: async () => undefined };
const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });
const KEINE_RECHTE = async () => ({ status: 'ready', rolle: 'leser', rechte: {} });
const KENNUNG = 'P-1';
const MERK = 'Area_Package.mdda';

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
const daten = (p, schluessel) => extractFrontmatter(lies(p)).data[schluessel];

// --- Fassung 1 ----------------------------------------------------------------------------

const SCHRITTE = [
  { n: 1, op: 'addField', field: { name: 'title', type: 'string' }, after: null },
  { n: 2, op: 'addField', field: { name: 'pages', type: 'number' }, after: 'title' },
];
const FELDER_1 = [
  { name: 'title', type: 'string', label: 'Titel' },
  { name: 'pages', type: 'number' },
];
const behaelter = (felder, mehr = {}) => ({
  key: 'title',
  display: 'title',
  fields: kopie(felder),
  schemaSteps: kopie(SCHRITTE),
  ...mehr,
});
const ROLLEN_1 = { roles: { leser: { read: ['Buecher'] } }, defaultRole: 'leser' };

// Die Kopf-Datei, wie das Einlesen sie hinterlässt; `strich` legt die
// Beschriftung auf die Strich-Zeile des ersten Feldes.
function buecherText({ label = 'Titel', display = 'title', strich = false } = {}) {
  const titel = strich
    ? [`    - label: ${label}`, '      name: title']
    : ['    - name: title', `      label: ${label}`];
  return [
    '---',
    'db-table:',
    '  key: title',
    `  display: ${display}`,
    '  fields:',
    ...titel,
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
    '```perspective-records',
    '|- id="r-00001"',
    '| Dune',
    '| 412',
    '```',
    '',
  ].join('\n');
}

function steckbriefText({ roles = ROLLEN_1.roles, defaultRole = 'leser' } = {}) {
  const zeilen = ['---', 'db-database:', '  name: Bibliothek', '  roles:'];
  for (const [rolle, wert] of Object.entries(roles)) {
    zeilen.push(`    ${rolle}:`);
    for (const [op, tabellen] of Object.entries(wert))
      zeilen.push(`      ${op}: [${tabellen.join(', ')}]`);
  }
  zeilen.push(`  defaultRole: ${defaultRole}`, '  users:', '    anna: leser', '---', '');
  return zeilen.join('\n');
}

function merkInhalt(fassung) {
  return {
    schemaVersion: fassung,
    package: { id: KENNUNG, revision: 1, name: 'Bibliothek', version: '1.0' },
    importedAt: '2026-11-02T10:00:00Z',
    transaction: '1',
    files: [{ path: 'Buecher.md', sha256: 'a'.repeat(64) }],
    tables: {
      Buecher: {
        storage: 'table',
        definition: behaelter(FELDER_1),
        localStep: 2,
        fields: FELDER_1.map((f, k) => ({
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
    ...(fassung >= 3 ? kopie(ROLLEN_1) : {}),
  };
}

function bereich({ fassung = 3, kopf = {}, steckbrief = {} } = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-angaben-'));
  tmpDirs.push(wurzel);
  return {
    wurzel,
    buecher: schreibe(path.join(wurzel, 'Buecher.md'), buecherText(kopf)),
    steckbrief: schreibe(path.join(wurzel, 'Bibliothek.md'), steckbriefText(steckbrief)),
    merk: schreibe(path.join(wurzel, MERK), `${JSON.stringify(merkInhalt(fassung), null, 2)}\n`),
  };
}

// Die Lieferung der Fassung 2; ohne `rollen` trägt sie keinen Steckbrief.
function lieferung({ felder = FELDER_1, mehr = {}, rollen } = {}) {
  const l = {
    beschreibung: {
      id: KENNUNG,
      revision: 2,
      name: 'Bibliothek',
      version: '2.0',
      created: '2026-11-20T10:00:00Z',
      files: [{ path: 'Buecher.md', sha256: 'd'.repeat(64) }],
    },
    tabellen: { Buecher: { storage: 'table', behaelter: behaelter(felder, mehr) } },
  };
  if (rollen) l.steckbrief = { text: steckbriefText(rollen) };
  return l;
}

const MIT_BUCHTITEL = [{ ...FELDER_1[0], label: 'Buchtitel' }, FELDER_1[1]];

// --- Strecke ------------------------------------------------------------------------------

function sicht(wurzel) {
  const pfade = fs
    .readdirSync(wurzel)
    .filter((n) => n.endsWith('.md'))
    .map((n) => path.join(wurzel, n));
  const marke = (p) => {
    const text = lies(p);
    if (text.includes('db-table:')) return ['table'];
    return text.includes('db-database:') ? ['database'] : [];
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

async function aktualisiere(b, l, wahl) {
  const a = strecke(b.wurzel);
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

const stand = (b) => [b.buecher, b.steckbrief, b.merk].map(lies);
const titel = (b) => daten(b.buecher, 'db-table').fields[0];

// --- Angaben ------------------------------------------------------------------------------

describe('Angaben ohne Schritt in der Aktualisierung (4T-002774, E4, E5)', () => {
  it('aktualisiert eine unverändert gelassene Angabe, auch an einer Tabelle ohne Schritt', async () => {
    const b = bereich();
    const display = { display: 'pages' };
    const { vorschau, ergebnis } = await aktualisiere(
      b,
      lieferung({ felder: MIT_BUCHTITEL, mehr: display }),
    );
    expect(vorschau.angaben.Buecher.felder).toEqual([
      {
        row: 1,
        feld: 'title',
        angaben: [{ angabe: 'label', ausgang: 'updated', wert: 'Buchtitel' }],
      },
    ]);
    expect(vorschau.angaben.Buecher.tabelle).toEqual([
      { angabe: 'display', ausgang: 'updated', wert: 'pages' },
    ]);
    expect(titel(b)).toMatchObject({ name: 'title', label: 'Buchtitel', origin: 'package' });
    expect(daten(b.buecher, 'db-table').display).toBe('pages');
    // Je Änderung ein eigener Definitions-Beleg, beide unter dem einen Vorgang.
    const belege = await belegeVon(b.buecher);
    expect(belege.map((x) => x.schritt)).toEqual([null, null]);
    expect(new Set(belege.map((x) => x.vorgang))).toEqual(new Set([String(ergebnis.vorgang)]));
    const merk = JSON.parse(lies(b.merk));
    expect(merk.schemaVersion).toBe(3);
    expect(merk.tables.Buecher.definition.fields[0].label).toBe('Buchtitel');
  });

  it('lässt eine selbst geänderte Angabe stehen und meldet sie', async () => {
    const b = bereich({ kopf: { label: 'Mein Titel' } });
    const vorher = lies(b.buecher);
    const { vorschau } = await aktualisiere(b, lieferung());
    expect(vorschau.angaben.Buecher.felder[0].angaben).toEqual([
      { angabe: 'label', ausgang: 'kept', wert: 'Titel' },
    ]);
    expect(lies(b.buecher)).toBe(vorher);
    expect(await belegeVon(b.buecher)).toEqual([]);
  });

  it('bietet bei beidseitiger Änderung die Wahl an; ohne Wahl bleibt die eigene', async () => {
    const b = bereich({ kopf: { label: 'Mein Titel' } });
    const { vorschau } = await aktualisiere(b, lieferung({ felder: MIT_BUCHTITEL }));
    expect(vorschau.angaben.Buecher.felder[0].angaben[0]).toMatchObject({
      angabe: 'label',
      ausgang: 'choice',
      meldung: { wahlen: ['decline', 'accept'], vorgabe: 'decline', gewaehlt: 'decline' },
    });
    expect(titel(b).label).toBe('Mein Titel');
  });

  it('übernimmt die gelieferte Angabe mit der Wahl «übernehmen»', async () => {
    const b = bereich({ kopf: { label: 'Mein Titel' } });
    const wahl = [{ tabelle: 'Buecher', row: 1, aspekt: 'label', wahl: 'accept' }];
    const { ergebnis } = await aktualisiere(b, lieferung({ felder: MIT_BUCHTITEL }), wahl);
    expect(ergebnis.angaben.Buecher.felder[0].angaben[0].meldung.gewaehlt).toBe('accept');
    expect(titel(b).label).toBe('Buchtitel');
  });

  it('hält schon in der Vorschau, wenn sich die Angabe nicht zeilenweise schreiben lässt', async () => {
    const b = bereich({ kopf: { strich: true } });
    const vorher = stand(b);
    const a = strecke(b.wurzel);
    const v = await a.vorschau(b.wurzel, { lieferung: lieferung({ felder: MIT_BUCHTITEL }) });
    expect(v).toMatchObject({
      ok: false,
      code: PLAN_CODES.definitionNichtZeilenweise,
      tabelle: 'Buecher',
    });
    expect(stand(b)).toEqual(vorher);
  });

  // 3E-000269 (Review Runde 2): Seit der Prüfung vor jeder Planung verlangt jede
  // Aktualisierung die Erlaubnis an allen Tabellen; der Fall hält fest, dass das
  // auch gilt, wenn das Paket allein Angaben ändert.
  it('verlangt die Erlaubnis an allen Tabellen auch dann, wenn das Paket allein Angaben ändert', async () => {
    const b = bereich();
    const a = strecke(b.wurzel, { rechteFuer: KEINE_RECHTE });
    const v = await a.vorschau(b.wurzel, { lieferung: lieferung({ felder: MIT_BUCHTITEL }) });
    expect(v).toMatchObject({ ok: false, code: SCHEMA_CODES.nichtErlaubt });
  });
});

// --- Rollen -------------------------------------------------------------------------------

describe('Rollen in der Aktualisierung (4T-002774, E7)', () => {
  const NEU = {
    roles: { leser: { read: ['Buecher'] }, pflege: { write: ['Buecher'] } },
    defaultRole: 'pflege',
  };

  it('legt eine neue Rolle an, setzt die Vorgabe-Rolle und lässt users unberührt', async () => {
    const b = bereich();
    const { vorschau } = await aktualisiere(b, lieferung({ rollen: NEU }));
    expect(vorschau.rollen.rollen).toEqual([
      { rolle: 'pflege', ausgang: 'updated', wert: { write: ['Buecher'] } },
    ]);
    expect(vorschau.rollen.vorgabe).toEqual({ ausgang: 'updated', wert: 'pflege' });
    const steckbrief = daten(b.steckbrief, 'db-database');
    expect(steckbrief.roles).toEqual(NEU.roles);
    expect(steckbrief.defaultRole).toBe('pflege');
    expect(steckbrief.users).toEqual({ anna: 'leser' });
    // Der Steckbrief bekommt keinen Definitions-Beleg; die Merk-Datei hält die Lieferung.
    expect(fs.existsSync(belegPfadFuer(b.steckbrief))).toBe(false);
    const merk = JSON.parse(lies(b.merk));
    expect({ roles: merk.roles, defaultRole: merk.defaultRole }).toEqual(NEU);
    expect(merk.users).toBeUndefined();
  });

  it('ohne Basis (Merk-Datei Fassung 2) meldet jede Abweichung mit Wahl', async () => {
    const b = bereich({ fassung: 2 });
    const vorher = lies(b.steckbrief);
    const { vorschau } = await aktualisiere(b, lieferung({ rollen: NEU }));
    expect(vorschau.rollen.rollen.map((r) => [r.rolle, r.ausgang])).toEqual([['pflege', 'choice']]);
    expect(vorschau.rollen.vorgabe.ausgang).toBe('choice');
    expect(lies(b.steckbrief)).toBe(vorher);
    // Die Merk-Datei hält danach die gelieferten Rollen als Basis der nächsten Fassung.
    const merk = JSON.parse(lies(b.merk));
    expect(merk.schemaVersion).toBe(3);
    expect(merk.roles).toEqual(NEU.roles);
  });

  it('ohne gelieferten Steckbrief bleiben die Rollen der Merk-Datei stehen', async () => {
    const b = bereich();
    const { vorschau } = await aktualisiere(b, lieferung());
    expect(vorschau.rollen).toBeNull();
    const merk = JSON.parse(lies(b.merk));
    expect({ roles: merk.roles, defaultRole: merk.defaultRole }).toEqual(ROLLEN_1);
  });

  // 3E-000269 (Review Runde 2): wie oben, hier für ein Paket, das allein die Rollen ändert.
  it('verlangt die Erlaubnis an allen Tabellen auch dann, wenn das Paket allein die Rollen ändert', async () => {
    const b = bereich();
    const a = strecke(b.wurzel, { rechteFuer: KEINE_RECHTE });
    const v = await a.vorschau(b.wurzel, { lieferung: lieferung({ rollen: NEU }) });
    expect(v).toMatchObject({ ok: false, code: SCHEMA_CODES.nichtErlaubt });
  });

  it('weist ab, wenn sich die Rollen nach der Vorschau geändert haben', async () => {
    const b = bereich();
    const l = lieferung({ rollen: NEU });
    const a = strecke(b.wurzel);
    const v = await a.vorschau(b.wurzel, { lieferung: l });
    expect(v.ok).toBe(true);
    schreibe(
      b.steckbrief,
      steckbriefText({ defaultRole: 'leser', roles: { leser: { read: ['X'] } } }),
    );
    const vorher = stand(b);
    expect(await a.wende(b.wurzel, { lieferung: l, signatur: v.signatur })).toMatchObject({
      ok: false,
      code: EINLESE_CODES.standGeaendert,
    });
    expect(stand(b)).toEqual(vorher);
  });
});
