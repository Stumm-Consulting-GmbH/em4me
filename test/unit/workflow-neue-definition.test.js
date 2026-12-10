// 4T-003054 (Story 4S-001215, AK11): Die Workflow-Befehle `create` und `copy`
// legen eine Tabellen-Datei oder einen Steckbrief nur mit dem Recht
// «Definition ändern» an, nach derselben Regel wie das erste Speichern einer
// Definition. Geprüft am echten Schritt-Modul mit dem echten Schutz der
// Definition und echter Rechte-Auflösung über einer Sicht von der Platte; der
// Bereich und seine Rollen kommen aus `eingriffs-schutz-helfer.js` (max:
// Vorgabe-Rolle assistant, «Definition ändern» nur an Loans; anna: alles;
// vera: «Definition ändern» an allen Tabellen).
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  STECKBRIEF,
  TABELLE,
  aufraeumen,
  bereich,
  schutzFuer,
  sichtVon,
  tDe,
  workflow,
} from './eingriffs-schutz-helfer.js';

const require = createRequire(import.meta.url);
const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');
const mddStore = require('../../src/main/documents/mdd-store.js');

afterEach(aufraeumen);

// Der Schutz der Definition wie in der Verdrahtung (`app/wiring.js`), mit fester
// Anmeldung und einer Sicht, die bei jeder Frage frisch von der Platte liest.
function definitionsSchutzFuer(b, { benutzer = 'max', aktiv = true, status = 'ready' } = {}) {
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: () => ({ status: 'ready', sicht: sichtVon(b.wurzel) }),
    fsp: fs.promises,
    herkunft: () => ({ benutzer, rechner: 'pc' }),
  });
  return erzeugeDefinitionsSchutz({
    tabellenSicht: () => ({ status, meta: { wurzel: b.wurzel } }),
    rechteFuer,
    erweiterungAktiv: () => aktiv,
  });
}

// Die Workflow-Schritte mit beiden Schutzen derselben Anmeldung.
function lauf(b, optionen = {}) {
  return workflow(b, schutzFuer(b, optionen), {
    definitionsSchutz: definitionsSchutzFuer(b, optionen),
  }).lauf;
}

// `create` mit dem Text als Vorlage des Schritts.
const anlegen = (l, ziel, text) => l('create', [ziel], { source: { kind: 'template', text } });

// Alle Einträge unter dem temporären Ordner, auch Begleitdateien und Ordner.
function bestand(b) {
  const liste = [];
  const offen = [b.dir];
  while (offen.length) {
    const aktuell = offen.pop();
    for (const e of fs.readdirSync(aktuell, { withFileTypes: true })) {
      const voll = path.join(aktuell, e.name);
      liste.push(path.relative(b.dir, voll));
      if (e.isDirectory()) offen.push(voll);
    }
  }
  return liste.sort();
}

// Eine Begleitdatei mit Dokument-Notiz neben der Datei; die Notiz reist beim Kopieren mit.
function begleitdatei(abs) {
  const container = mddStore.setNote(mddStore.emptyContainer(), 'Notiz', Date.UTC(2026, 0, 1));
  fs.writeFileSync(abs.replace(/.md$/, '.mdd'), mddStore.serializeContainer(container), 'utf8');
}

const NEUE_TABELLE = ['---', 'db-table:', '  name: Neu', '---', '', '# Neu', ''].join('\n');

describe('create und copy einer Definition verlangen «Definition ändern» (4T-003054)', () => {
  it('N1: create einer Tabellen-Datei ohne das Recht hält an; keine Datei, kein Ziel-Ordner', async () => {
    const b = bereich();
    const vorher = bestand(b);
    const l = lauf(b);
    expect(await anlegen(l, 'DB/Neu.md', NEUE_TABELLE)).toEqual({
      ok: false,
      code: 'dbDefineMissingNew',
      detail: { table: 'Neu', role: 'assistant' },
    });
    expect(await anlegen(l, 'DB/Neu/Neu.md', NEUE_TABELLE)).toMatchObject({
      ok: false,
      code: 'dbDefineMissingNew',
    });
    expect(bestand(b)).toEqual(vorher);
  });

  it('N2: create eines Steckbriefs ohne das Recht an allen Tabellen hält an', async () => {
    const b = bereich();
    const vorher = bestand(b);
    // vera hat «Definition ändern» nur über `all`; max fehlt es an Library.
    expect(await anlegen(lauf(b), 'Zweit/Library Database.md', STECKBRIEF)).toEqual({
      ok: false,
      code: 'dbDefineMissingNewDatabase',
      detail: { table: 'Library', role: 'assistant' },
    });
    expect(bestand(b)).toEqual(vorher);
  });

  it('N3: mit dem Recht entsteht die Tabellen-Datei, auch im neuen Ordner', async () => {
    const b = bereich();
    for (const benutzer of ['anna', 'vera']) {
      const ziel = `DB/${benutzer}/Neu.md`;
      const r = await anlegen(lauf(b, { benutzer }), ziel, NEUE_TABELLE);
      expect(r.ok, benutzer).toBe(true);
      expect(fs.readFileSync(b.abs(ziel), 'utf8')).toBe(NEUE_TABELLE);
    }
  });

  it('N4: ohne geltende Rolle und bei ausgeschalteter Erweiterung bleibt create, wie es war', async () => {
    const ohne = bereich({ mitDatenbank: false });
    expect((await anlegen(lauf(ohne), 'DB/Neu.md', NEUE_TABELLE)).ok).toBe(true);
    expect((await anlegen(lauf(ohne), 'DB/Library Database.md', STECKBRIEF)).ok).toBe(true);
    const aus = bereich();
    expect((await anlegen(lauf(aus, { aktiv: false }), 'DB/Neu.md', NEUE_TABELLE)).ok).toBe(true);
    expect(aus.da('DB/Neu.md')).toBe(true);
  });

  it('N5: ist die Erlaubnis-Menge nicht bestimmbar, hält create an', async () => {
    const b = bereich();
    const vorher = bestand(b);
    expect(await anlegen(lauf(b, { status: 'indexing' }), 'DB/Neu.md', NEUE_TABELLE)).toEqual({
      ok: false,
      code: 'dbRightsUndeterminedNew',
      detail: { table: 'Neu', role: '' },
    });
    expect(bestand(b)).toEqual(vorher);
  });

  it('N6: eine gewöhnliche Datei legt create auch ohne das Recht an', async () => {
    const b = bereich();
    expect((await anlegen(lauf(b), 'DB/Notiz.md', '# Notiz\n')).ok).toBe(true);
    expect(b.da('DB/Notiz.md')).toBe(true);
  });

  it('N7: ein belegtes Ziel bleibt targetExists, auch ohne das Recht', async () => {
    const b = bereich();
    expect(await anlegen(lauf(b), 'DB/Library.md', TABELLE)).toMatchObject({
      ok: false,
      code: 'targetExists',
    });
    expect(await lauf(b)('copy', ['DB/Library.md', 'DB/Loans.md'])).toMatchObject({
      ok: false,
      code: 'targetExists',
    });
  });

  it('N8: copy einer Tabellen-Datei ohne das Recht hält an; keine Kopie, keine Begleitdatei', async () => {
    const b = bereich();
    // Eine Begleitdatei der Quelle, damit ihr Ausbleiben am Ziel etwas besagt.
    begleitdatei(b.library);
    const vorher = bestand(b);
    expect(await lauf(b)('copy', ['DB/Library.md', 'DB/Kopie/Library 2.md'])).toEqual({
      ok: false,
      code: 'dbDefineMissingNew',
      detail: { table: 'Library 2', role: 'assistant' },
    });
    expect(bestand(b)).toEqual(vorher);
  });

  it('N9: copy des Steckbriefs ohne das Recht hält an; mit dem Recht entsteht die Kopie', async () => {
    const b = bereich();
    const vorher = bestand(b);
    expect(await lauf(b)('copy', ['DB/Library Database.md', 'DB/Zweit.md'])).toEqual({
      ok: false,
      code: 'dbDefineMissingNewDatabase',
      detail: { table: 'Library', role: 'assistant' },
    });
    expect(bestand(b)).toEqual(vorher);
    // Mit dem Recht entsteht ein zweiter Steckbrief (Randfall, keine eigene Regel).
    expect(
      (await lauf(b, { benutzer: 'anna' })('copy', ['DB/Library Database.md', 'DB/Zweit.md'])).ok,
    ).toBe(true);
    expect(b.da('DB/Zweit.md')).toBe(true);
  });

  it('N10: copy prüft den Text, wenn das Ziel Markdown ist, und nur dann', async () => {
    const b = bereich();
    b.schreibe('Ablage/Tabelle.txt', NEUE_TABELLE);
    expect(await lauf(b)('copy', ['Ablage/Tabelle.txt', 'DB/Neu.md'])).toMatchObject({
      ok: false,
      code: 'dbDefineMissingNew',
    });
    expect((await lauf(b)('copy', ['DB/Library.md', 'Ablage/Library.txt'])).ok).toBe(true);
    expect(b.da('DB/Neu.md')).toBe(false);
    expect(b.da('Ablage/Library.txt')).toBe(true);
  });

  it('N11: copy mit dem Recht und copy einer gewöhnlichen Datei bleiben, wie sie waren', async () => {
    const b = bereich();
    begleitdatei(b.library);
    expect(
      (await lauf(b, { benutzer: 'vera' })('copy', ['DB/Library.md', 'DB/Library 2.md'])).ok,
    ).toBe(true);
    expect((await lauf(b)('copy', ['Notiz.md', 'DB/Notiz.md'])).ok).toBe(true);
    expect(b.da('DB/Library 2.md')).toBe(true);
    expect(b.da('DB/Library 2.mdd')).toBe(true);
    expect(b.da('DB/Notiz.md')).toBe(true);
  });

  it('N12: die drei Meldungen nennen Rolle und Tabelle und sagen, dass nichts angelegt wird', () => {
    for (const code of ['dbDefineMissingNew', 'dbDefineMissingNewDatabase']) {
      const text = tDe(`workflow.fehlschlag.${code}`);
      expect(text, code).toContain('{role}');
      expect(text, code).toContain('{table}');
      expect(text, code).toMatch(/wird nicht angelegt$/);
    }
    expect(tDe('workflow.fehlschlag.dbRightsUndeterminedNew')).toMatch(
      /die Datei wird nicht angelegt$/,
    );
  });
});

// Sicherheits-Review und Zweitblick Runde 4, Nr. 1: Die Fälle oben setzen den
// Schutz selbst ein und blieben grün, obwohl die Verdrahtung ihn den
// Workflow-Schritten nie übergab. Dieser Fall hält die Übergabe-Kette im
// Programm fest: Verdrahtung gibt ihn heraus, main.js reicht die Verdrahtung
// an die Kanäle, der Workflow-Kanal reicht seine Abhängigkeiten an die Schritte.
describe('der Schutz erreicht die Workflow-Schritte im Programm (4T-003054)', () => {
  const quelle = (rel) => fs.readFileSync(path.join(__dirname, '../../src/main', rel), 'utf8');

  it('Verdrahtung → Abhängigkeiten der Kanäle → Datei-Schritte', () => {
    const verdrahtung = quelle('app/wiring.js');
    const rueckgabe = verdrahtung.slice(verdrahtung.lastIndexOf('\n  return {'));
    expect(rueckgabe).toMatch(/^\s*definitionsSchutz,$/m);
    expect(quelle('main.js')).toMatch(/const ipcDeps = \{[\s\S]{0,200}\.\.\.wiring,/);
    expect(quelle('ipc/workflows.js')).toContain('createWorkflowFileSteps({ ...deps, cascade })');
    expect(quelle('workflows/workflow-file-steps.js')).toContain(
      'const { eingriffsSchutz, definitionsSchutz } = deps;',
    );
  });
});
