// 4T-002889 (Story 4S-001263): Die Wurzel des Bereichs nehmen `rename` und
// `delete` eines Workflows nur mit dem Zusatz `allow-root`; dazu der
// Zwischenspeicher nach dem Löschen der Wurzel, Ordner ohne bereite Sicht, die
// Texte der Abweisung und der Bau des Schutzes. Zweiter Teil der Prüf-Tafel des
// Vorgangs, abgetrennt von `eingriffs-schutz.test.js` am Zeilen-Budget; der
// gemeinsame Bestand steht in `eingriffs-schutz-helfer.js`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  DE,
  aufraeumen,
  bereich,
  pruefe,
  schutzFuer,
  workflow,
} from './eingriffs-schutz-helfer.js';

const require = createRequire(import.meta.url);
const {
  EINGRIFF_CODES,
  erzeugeEingriffsSchutz,
  eingriffsText,
} = require('../../src/main/database/eingriffs-schutz.js');
const { runWorkflow, deletesAreaRoot } = require('../../src/shared/workflows/workflow-runner.js');

afterEach(aufraeumen);

// --- Wurzel des Bereichs -------------------------------------------------------
describe('Wurzel des Bereichs nur mit allow-root (4T-002889)', () => {
  it('T17a: ohne Zusatz scheitern rename und delete an der Wurzel; unter/.. und absolute Pfade schon an der Prüfung', async () => {
    const b = bereich({ mitDatenbank: false });
    const w = workflow(b, schutzFuer(b));
    for (const schreibweise of ['.', './']) {
      expect(await w.lauf('delete', [schreibweise]), schreibweise).toMatchObject({
        ok: false,
        code: 'deleteAreaRoot',
      });
      expect(await w.lauf('rename', [schreibweise, 'X']), schreibweise).toMatchObject({
        ok: false,
        code: 'renameAreaRoot',
      });
    }
    expect(w.weg).toEqual([]);
    expect(fs.readdirSync(b.wurzel).sort()).toEqual(['Notiz.md', 'Sub']);
    // Festgehalten: `unter/..` und ein absoluter Pfad scheitern an der Prüfung
    // der Zeile (Bereichsgrenze), bevor ein Schritt läuft; `.` und `./` nicht.
    for (const zeile of [
      'delete "Sub/.."',
      'rename "Sub/.." "X"',
      'delete "C:/Bereich"',
      'rename "/Bereich" "X"',
    ]) {
      expect(
        pruefe(zeile).findings.map((f) => f.code),
        zeile,
      ).toEqual(['pathOutsideArea']);
    }
    expect(pruefe('delete "."').findings).toEqual([]);
    // Die Meldung nennt den Zusatz, in allen fünf Sprachen.
    for (const sprache of ['de', 'en', 'fr', 'es', 'it']) {
      const texte = require(`../../src/i18n/fragments/${sprache}/workflows.json`);
      expect(texte['workflow.fehlschlag.deleteAreaRoot'], sprache).toContain('allow-root');
      expect(texte['workflow.fehlschlag.renameAreaRoot'], sprache).toContain('allow-root');
    }
  });

  it('T17b: mit Zusatz räumt rename den Inhalt in den Unterordner, delete legt den Bereich in den Papierkorb; der Lauf endet dort', async () => {
    const b = bereich({ mitDatenbank: false });
    const w = workflow(b, schutzFuer(b));
    const plan = (zeilen) => ({
      path: path.join(b.wurzel, 'Workflows', 'Ablauf.md'),
      name: 'Ablauf',
      steps: zeilen,
      children: {},
    });
    const schritte = [];
    const enden = [];
    const deps = {
      flushBuffers: async () => {},
      step: async (_p, step) => {
        schritte.push(`${step.keyword}:${step.args[0]}`);
        return w.lauf(step.keyword, step.args, { allowRoot: step.allowRoot });
      },
      finish: (_p, e) => enden.push(e),
    };
    const s = (line, keyword, args, allowRoot) => ({
      line,
      blockLine: line,
      keyword,
      args,
      allowRoot,
      source: null,
      position: null,
    });

    const umraeumen = await runWorkflow(
      plan([s(4, 'rename', ['.', 'Alt'], true), s(5, 'create', ['Neu.md'])]),
      deps,
    );
    expect(umraeumen).toMatchObject({
      status: 'stopped',
      line: 4,
      areaEnd: { kind: 'areaContentMoved', area: 'Bereich', target: 'Alt' },
    });
    expect(schritte).toEqual(['rename:.']);
    expect(fs.readdirSync(b.wurzel)).toEqual(['Alt']);
    expect(fs.readdirSync(b.abs('Alt')).sort()).toEqual(['Notiz.md', 'Sub']);
    expect(DE['workflow.lauf.bereichUmgeraeumt']).toContain('{target}');

    schritte.length = 0;
    const loeschen = plan([s(4, 'delete', ['./'], true), s(5, 'create', ['Neu.md'])]);
    expect(deletesAreaRoot(loeschen)).toBe(true);
    const fort = await runWorkflow(loeschen, deps);
    expect(fort).toMatchObject({
      status: 'stopped',
      areaEnd: { kind: 'areaTrashed', area: 'Bereich' },
    });
    expect(schritte).toEqual(['delete:./']);
    expect(w.weg).toEqual([b.wurzel]);
    expect(fs.existsSync(b.wurzel)).toBe(false);
    expect(enden.map((e) => e.areaEnd.kind)).toEqual(['areaContentMoved', 'areaTrashed']);
    // Die eine Bestätigung nennt den Bereich nur, wenn die Wurzel gemeint ist.
    expect(deletesAreaRoot(plan([s(4, 'delete', ['.'], false)]))).toBe(false);
    expect(deletesAreaRoot(plan([s(4, 'delete', ['Notiz.md'], true)]))).toBe(false);
    expect(DE['workflow.loeschen.wurzel']).toContain('{area}');
  });

  it('T17d: Datenbank, Rolle mit «Definition ändern»: ohne Zusatz abgewiesen, mit Zusatz erlaubt', async () => {
    const b = bereich();
    const w = workflow(b, schutzFuer(b, { benutzer: 'anna' }));
    expect((await w.lauf('delete', ['.'])).code).toBe('deleteAreaRoot');
    expect((await w.lauf('rename', ['.', 'Alt'])).code).toBe('renameAreaRoot');
    const umraeumen = await w.lauf('rename', ['.', 'Alt'], { allowRoot: true });
    expect(umraeumen.ok).toBe(true);
    expect(umraeumen.effect.areaEnd.kind).toBe('areaContentMoved');
    expect(b.da('Alt/DB/Library.md')).toBe(true);
    const fort = await w.lauf('delete', ['.'], { allowRoot: true });
    expect(fort.ok).toBe(true);
    expect(fort.effect.areaEnd.kind).toBe('areaTrashed');
    expect(w.weg).toEqual([b.wurzel]);
  });

  it('T17e: Datenbank, Rolle ohne «Definition ändern», mit Zusatz: abgewiesen mit der Rechte-Meldung, Bereich unverändert', async () => {
    const b = bereich();
    const w = workflow(b, schutzFuer(b));
    for (const [keyword, args] of [
      ['delete', ['.']],
      ['rename', ['.', 'Alt']],
    ]) {
      const r = await w.lauf(keyword, args, { allowRoot: true });
      expect(r.ok, keyword).toBe(false);
      expect(EINGRIFF_CODES, keyword).toContain(r.code);
    }
    expect(w.weg).toEqual([]);
    expect(fs.readdirSync(b.wurzel).sort()).toEqual(['DB', 'Notiz.md', 'Sub']);
  });

  it('T17f: das leere Ziel scheitert an der Prüfung der Zeile wie heute', () => {
    expect(pruefe('delete ""').findings.map((f) => f.code)).toEqual(['pathEmpty']);
    expect(pruefe('delete "" allow-root').findings.map((f) => f.code)).toEqual(['pathEmpty']);
    expect(pruefe('rename "" "X" allow-root').findings.map((f) => f.code)).toEqual(['pathEmpty']);
  });

  it('T19: unterhalb der Wurzel ist allow-root wirkungslos', async () => {
    const b = bereich();
    const w = workflow(b, schutzFuer(b));
    expect(await w.lauf('delete', ['DB/Library.md'], { allowRoot: true })).toMatchObject({
      ok: false,
      code: 'dbDefineMissing',
    });
    expect(await w.lauf('rename', ['DB/Library.md', 'B.md'], { allowRoot: true })).toMatchObject({
      ok: false,
      code: 'dbDefineMissing',
    });
    const umbenannt = await w.lauf('rename', ['Notiz.md', 'N2.md'], { allowRoot: true });
    expect(umbenannt.ok).toBe(true);
    expect(umbenannt.effect.areaEnd).toBeUndefined();
    const ordner = await w.lauf('delete', ['Sub'], { allowRoot: true });
    expect(ordner.ok).toBe(true);
    expect(ordner.effect.areaEnd).toBeUndefined();
    expect(w.weg).toEqual([b.abs('Sub')]);
  });
});

// 4T-002889 (Review Runde 1, Nr. 2 b): Nach `delete . allow-root` hat der
// Zwischenspeicher des Index keinen Ort mehr. Das Schreiben (`ersetzeDatei` in
// src/main/documents/atomic-write.js) legt fehlende Ordner nicht an: Es schreibt
// eine Schattenkopie neben das Ziel und benennt sie um, ohne `mkdir`; die
// gelöschte Wurzel entsteht also nicht neu. Ohne die Prüfung der Wurzel stünde
// dafür eine Warnung in der Konsole.
describe('Zwischenspeicher nach dem Löschen der Wurzel (4T-002889, T17b)', () => {
  const { writeAreaCache } = require('../../src/main/index/cache.js');
  const { MDDA_CACHE_FILENAME } = require('../../src/main/documents/mdd-store.js');
  const eintrag = (wurzel, cachePath = path.join(wurzel, MDDA_CACHE_FILENAME)) => ({
    isArea: true,
    wurzel,
    cachePath,
    files: new Map(),
    cacheFiles: new Map(),
  });
  async function mitWarnungen(fn) {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await fn();
      return warnung.mock.calls.map((c) => c[0]);
    } finally {
      warnung.mockRestore();
    }
  }

  it('fehlt die Wurzel, bleibt das Schreiben ohne Warnung, und kein Ordner entsteht neu', async () => {
    const b = bereich({ mitDatenbank: false });
    const w = workflow(b, schutzFuer(b));
    expect((await w.lauf('delete', ['.'], { allowRoot: true })).ok).toBe(true);
    expect(fs.existsSync(b.wurzel)).toBe(false);
    expect(await mitWarnungen(() => writeAreaCache(eintrag(b.wurzel)))).toEqual([]);
    expect(fs.existsSync(b.wurzel)).toBe(false);
    expect(fs.readdirSync(b.dir)).toEqual([]);
  });

  it('liegt die Wurzel da, warnt ein fehlgeschlagenes Schreiben weiter; ein gelungenes legt die Datei an', async () => {
    const b = bereich({ mitDatenbank: false });
    const daneben = path.join(b.wurzel, 'fehlt', MDDA_CACHE_FILENAME);
    expect(await mitWarnungen(() => writeAreaCache(eintrag(b.wurzel, daneben)))).toEqual([
      'Area_Cache schreiben fehlgeschlagen:',
    ]);
    expect(fs.existsSync(path.dirname(daneben))).toBe(false);
    expect(await mitWarnungen(() => writeAreaCache(eintrag(b.wurzel)))).toEqual([]);
    expect(b.da(MDDA_CACHE_FILENAME)).toBe(true);
  });
});

// 4T-002889 (Review Runde 1, Nr. 6): Ist die Sicht nicht bereit, sucht die
// Prüfung eines Ordners die Dateien selbst, über die Naht `fsp` wie beim Lesen.
describe('Ordner ohne bereite Sicht über die Naht (4T-002889)', () => {
  it('liest den Ordner über fsp.readdir und weist die Tabelle darin ab', async () => {
    const b = bereich();
    const gelesen = [];
    const schutz = erzeugeEingriffsSchutz({
      tabellenSicht: () => ({ status: 'indexing', sicht: null }),
      rechteDerSicht: async () => {
        throw new Error('ohne bereite Sicht nicht gefragt');
      },
      erweiterungAktiv: () => true,
      fsp: {
        readFile: (...a) => fs.promises.readFile(...a),
        readdir: (ordner, ...rest) => {
          gelesen.push(ordner);
          return fs.promises.readdir(ordner, ...rest);
        },
      },
    });
    const urteil = await schutz.pruefeOrdner({ ordner: b.abs('DB'), bereichsWurzel: b.wurzel });
    expect(urteil).toMatchObject({
      abgewiesen: true,
      code: 'defineRechteNichtBestimmbar',
      grund: 'indexing',
      pfad: b.abs('DB/Library Database.md'),
    });
    expect(gelesen).toEqual([b.abs('DB')]);
    expect(await schutz.pruefeOrdner({ ordner: b.abs('Sub'), bereichsWurzel: b.wurzel })).toEqual({
      abgewiesen: false,
      lage: 'erlaubt',
    });
    expect(gelesen).toEqual([b.abs('DB'), b.abs('Sub')]);
  });
});

describe('Texte der Abweisung (4T-002889)', () => {
  it('nennen das Recht wie die Rollen-Einstellung, in jeder Sprache', () => {
    for (const sprache of ['de', 'en', 'fr', 'es', 'it']) {
      const texte = require(`../../src/i18n/fragments/${sprache}/database.json`);
      const t = (k) => texte[k];
      for (const urteil of [
        { code: 'defineNichtErlaubt', art: 'tabelle', tabelle: 'Library', rolle: 'r' },
        { code: 'defineNichtErlaubt', art: 'steckbrief', tabelle: 'Library', rolle: 'r' },
        {
          code: 'defineNichtErlaubt',
          art: 'steckbrief',
          tabelle: 'Library',
          rolle: 'r',
          restfall: true,
        },
      ]) {
        const satz = eingriffsText(urteil, t);
        expect(satz, sprache).toContain(texte['database.overview.allow.define']);
        expect(satz, sprache).not.toMatch(/\{(rolle|tabelle|recht)\}/);
      }
    }
  });
});

// Die Verdrahtung reicht keine eigene Auflösung herein; die Vorgabe des Moduls
// ist die der Schnittstelle. Ratsche der Verdrahtungs-Datei, 4T-002889.
describe('Bau des Schutzes (4T-002889)', () => {
  it('verlangt die Sicht, lässt die Auflösung weg und weist eine Nicht-Funktion ab', () => {
    const tabellenSicht = () => ({ status: 'ready', sicht: { dbKindsPerFile: new Map() } });
    expect(() => erzeugeEingriffsSchutz({})).toThrow(TypeError);
    expect(() => erzeugeEingriffsSchutz({ tabellenSicht, rechteDerSicht: 'nein' })).toThrow(
      TypeError,
    );
    const schutz = erzeugeEingriffsSchutz({ tabellenSicht, fsp: fs.promises });
    expect(typeof schutz.pruefeDatei).toBe('function');
  });
});

// --- Ineinander liegende Bereiche ---------------------------------------------
// 4T-002949 (Story 4S-001088, Entscheidung der Steuerung vom 2026-12-16): Bei
// ineinander liegenden Bereichen gilt überall der Steckbrief des innersten
// offenen Bereichs, beim Speichern, Löschen, Verschieben und im Workflow. Beide
// Schutz-Bausteine bekommen dazu einen Umschlag, der die Wurzel je Datei
// bestimmt; die Verdrahtung reicht die umschlossenen Bausteine an alle Kanäle.
describe('Innerster offener Bereich bei ineinander liegenden Bereichen (4T-002949, AK6)', () => {
  const { mitBereichsWurzel } = require('../../src/main/database/definitions-schutz.js');
  const { eingriffMitWurzel } = require('../../src/main/database/eingriffs-schutz.js');
  const { wirksameBereichsWurzel } = require('../../src/main/area/area-path.js');
  const AUSSEN = path.resolve(path.sep, 'Bereiche', 'Aussen');
  const INNEN = path.join(AUSSEN, 'Projekte', 'Innen');
  const NACHBAR = path.resolve(path.sep, 'Bereiche', 'Nachbar');
  const offen = () => [AUSSEN, INNEN, NACHBAR];
  const imInnen = path.join(INNEN, 'DB', 'Kunden.md');
  const imAussen = path.join(AUSSEN, 'DB', 'Library.md');

  it('I1 die mitgegebene äußere Wurzel weicht dem inneren offenen Bereich der Datei', () => {
    expect(wirksameBereichsWurzel(offen(), imInnen, AUSSEN)).toBe(INNEN);
    expect(wirksameBereichsWurzel(offen(), imInnen, null)).toBe(INNEN);
    expect(wirksameBereichsWurzel(offen(), imAussen, AUSSEN)).toBe(AUSSEN);
    // Gegenproben: eine innere mitgegebene Wurzel bleibt, auch wenn der Bereich
    // nicht offen ist; ein offener Bereich außerhalb der mitgegebenen Wurzel
    // verdrängt sie nicht; ohne offenen Bereich bleibt die mitgegebene.
    const tiefer = path.join(INNEN, 'DB');
    expect(wirksameBereichsWurzel(offen(), imInnen, tiefer)).toBe(tiefer);
    expect(wirksameBereichsWurzel([NACHBAR], imInnen, AUSSEN)).toBe(AUSSEN);
    expect(wirksameBereichsWurzel([], imInnen, AUSSEN)).toBe(AUSSEN);
    expect(wirksameBereichsWurzel(offen(), path.resolve(path.sep, 'x.md'), null)).toBe(null);
    // 4T-003401 (Antwort 199): Enthält die mitgegebene Wurzel die Datei nicht,
    // gilt der innerste offene Bereich der Datei; ohne ihn bleibt sie.
    const imNachbarUnter = path.join(NACHBAR, 'Sub', 'Seite.md');
    expect(wirksameBereichsWurzel(offen(), imNachbarUnter, AUSSEN)).toBe(NACHBAR);
    expect(wirksameBereichsWurzel(offen(), imInnen, NACHBAR)).toBe(INNEN);
    expect(wirksameBereichsWurzel([AUSSEN], imNachbarUnter, AUSSEN)).toBe(AUSSEN);
  });

  it('I2 Definitions-Schutz (Speichern, Anlegen, Workflow): Urteil mit der inneren Wurzel', async () => {
    const auftraege = [];
    const schutz = mitBereichsWurzel(async (auftrag) => {
      auftraege.push(auftrag);
      return { abgewiesen: false };
    }, offen);
    await schutz({ pfad: imInnen, bereichsWurzel: AUSSEN, alterText: null, neuerText: 'n' });
    await schutz({ pfad: imAussen, bereichsWurzel: AUSSEN, alterText: 'a', neuerText: 'b' });
    expect(auftraege.map((a) => a.bereichsWurzel)).toEqual([INNEN, AUSSEN]);
    expect(auftraege[0]).toMatchObject({ pfad: imInnen, alterText: null, neuerText: 'n' });
  });

  it('I3 Eingriffs-Schutz (Löschen, Verschieben, Umbenennen): je Datei und Ordner die innere Wurzel', async () => {
    const gesehen = [];
    const roh = {
      pruefeDatei: async (a) => {
        gesehen.push(['datei', a.pfad, a.bereichsWurzel]);
        return { abgewiesen: false, lage: 'erlaubt' };
      },
      pruefeDateien: async (a) => {
        gesehen.push(['dateien', a.pfade, a.bereichsWurzel]);
        const abgewiesen = a.pfade.includes(imInnen);
        return abgewiesen ? { abgewiesen: true, code: 'defineNichtErlaubt' } : { abgewiesen };
      },
      pruefeOrdner: async (a) => {
        gesehen.push(['ordner', a.ordner, a.bereichsWurzel]);
        return { abgewiesen: false, lage: 'erlaubt' };
      },
    };
    const schutz = eingriffMitWurzel(roh, offen);
    await schutz.pruefeDatei({ pfad: imInnen, bereichsWurzel: AUSSEN });
    await schutz.pruefeOrdner({ ordner: path.join(INNEN, 'DB'), bereichsWurzel: AUSSEN });
    await schutz.pruefeOrdner({ ordner: path.join(AUSSEN, 'DB'), bereichsWurzel: AUSSEN });
    const urteil = await schutz.pruefeDateien({
      pfade: [imAussen, imInnen],
      bereichsWurzel: AUSSEN,
    });
    expect(urteil).toMatchObject({ abgewiesen: true, code: 'defineNichtErlaubt' });
    expect(gesehen).toEqual([
      ['datei', imInnen, INNEN],
      ['ordner', path.join(INNEN, 'DB'), INNEN],
      ['ordner', path.join(AUSSEN, 'DB'), AUSSEN],
      ['dateien', [imAussen], AUSSEN],
      ['dateien', [imInnen], INNEN],
    ]);
    // Ausgeschaltete Erweiterung: das erste Urteil gilt, ohne weitere Fragen.
    const aus = eingriffMitWurzel(
      { ...roh, pruefeDateien: async () => ({ abgewiesen: false, lage: 'ausgeschaltet' }) },
      offen,
    );
    expect(await aus.pruefeDateien({ pfade: [imAussen, imInnen] })).toEqual({
      abgewiesen: false,
      lage: 'ausgeschaltet',
    });
    // Eine leere Liste urteilt der Schutz selbst (Zweitblick 2026-12-22).
    expect(await aus.pruefeDateien({ pfade: [] })).toEqual({
      abgewiesen: false,
      lage: 'ausgeschaltet',
    });
  });

  it('I4 die Verdrahtung reicht beide Bausteine umschlossen an Kanäle und Workflow-Schritte', () => {
    const quelle = fs.readFileSync(
      path.join(path.dirname(require.resolve('../../src/main/app/wiring.js')), 'wiring.js'),
      'utf8',
    );
    expect(quelle).toContain(
      'definitionsSchutz: mitBereichsWurzel(definitionsSchutz, () => appRegistry.areaRoots()),',
    );
    expect(quelle).toContain(
      'eingriffsSchutz: eingriffMitWurzel(eingriffsSchutz, () => appRegistry.areaRoots()),',
    );
  });
});
