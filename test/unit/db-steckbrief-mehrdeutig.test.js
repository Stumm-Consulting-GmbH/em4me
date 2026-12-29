// 4T-002931 (Story 4S-001267): Mehrere Steckbriefe einer Datenbank sperren
// geschützte Änderungen.
//
// Regressionstests zu den drei gemessenen Fällen vom 2026-11-26. Ausgang ist
// jeweils die Rolle «assistant» (Vorgabe-Rolle des Original-Steckbriefs) ohne
// das Recht `define` und ohne `delete` an der Tabelle «Library». Ein zweiter
// Steckbrief erlaubt der Vorgabe-Rolle alles:
//
//   Fall 1  ein zweiter Steckbrief «A Database.md», nach Dateinamen vor dem Original;
//   Fall 2  die Kopie aus dem Panel «Bereich», «Library Database-1.md», sortiert
//           ebenfalls vor das Original («-» steht vor «.»);
//   Fall 3  ein Steckbrief aus «Neue Datei aus Vorlage»; geprüft in beiden
//           Sortier-Reihenfolgen, weil der Name frei wählbar ist.
//
// Jeder Fall läuft in **beiden** Sortier-Reihenfolgen, damit kein Prüffall
// zufällig daran hängt, welcher Steckbrief zuerst kommt. Geprüft wird an drei
// Stellen: an `rechteZumSchreiben`, an der Rechte-Funktion der Schreib-
// Schnittstelle (`erzeugeRechteFuer` samt Prüf-Naht und Neuanlage) und am
// Schutz der Definition. Dazu die Lese-Kanäle und der Katalog-Hinweis.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const path = require('node:path');

const {
  rechteZumSchreiben,
  rechteDerSicht,
  rolleUndRechteDerTabelle,
  katalogUeberblick,
  createDatabaseCatalogCache,
  steckbriefNamen,
} = require('../../src/main/database/table-catalog.js');
const {
  erzeugeRechteFuer,
  berechtigungRegel,
  rechteMeldung,
} = require('../../src/main/database/record-regel-berechtigung.js');
const { LAGEN } = require('../../src/main/database/record-auftrag-pruefung.js');
const { erzeugeSchreibSchnittstelle } = require('../../src/main/database/record-auftrag.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = require('../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require('../../src/main/database/intent-recovery.js');
const { loeseLageAuf } = require('../../src/shared/database/auftrag-text.js');
const {
  REGEL_LAGEN,
  erzeugePruefNaht,
  leseRechteAntwort,
} = require('../../src/main/database/record-regeln.js');
const {
  erzeugeDefinitionsSchutz,
  abweisungsText,
  schutzMeldung,
} = require('../../src/main/database/definitions-schutz.js');
const { hinweisSatz, baueHinweis } = require('../../src/shared/database/table-hinweise.js');

const SPRACHEN = ['de', 'en', 'fr', 'es', 'it'];
const FRAGMENTE = Object.fromEntries(
  SPRACHEN.map((code) => [code, require(`../../src/i18n/fragments/${code}/database.json`)]),
);
const DE = FRAGMENTE.de;

const TABELLE = [
  '---',
  'db-table:',
  '  name: Library',
  '  fields:',
  '    - name: title',
  '      type: string',
  '      label: Title',
  '  key: title',
  '---',
  '',
].join('\n');

// Das Original: Die Vorgabe-Rolle darf an «Library» nur ändern.
const ORIGINAL = [
  '---',
  'db-database:',
  '  name: Library',
  '  roles:',
  '    assistant:',
  '      Library: [update]',
  '    verwalter:',
  '      all: [create, update, delete, define]',
  '  defaultRole: assistant',
  '  users:',
  '    vera: verwalter',
  '---',
  '',
].join('\n');

// Die Kopie: Sie erlaubt der Vorgabe-Rolle alles.
const OFFEN = ORIGINAL.replace('    assistant:\n      Library: [update]\n', '    assistant: all\n');

const WURZEL = path.resolve('/db');
const KOPF = path.join(WURZEL, 'Library.md');
const LOANS = path.join(WURZEL, 'Loans.md');
const ORIGINAL_PFAD = path.join(WURZEL, 'Library Database.md');

// Die drei Fälle mit dem Namen des zweiten Steckbriefs in beiden Reihenfolgen:
// `vorne` sortiert vor das Original, `hinten` dahinter.
const FAELLE = [
  { fall: 'Fall 1, zweiter Steckbrief', vorne: 'A Database.md', hinten: 'Z Database.md' },
  {
    fall: 'Fall 2, Kopie aus dem Panel «Bereich»',
    vorne: 'Library Database-1.md',
    // «_» steht nach «.», ein Leerzeichen stünde davor.
    hinten: 'Library Database_1.md',
  },
  {
    fall: 'Fall 3, Neue Datei aus Vorlage',
    vorne: 'Datenbank aus Vorlage.md',
    hinten: 'Unbenannt.md',
  },
];
const REIHENFOLGEN = FAELLE.flatMap((f) => [
  { ...f, name: f.vorne, lage: 'vor dem Original' },
  { ...f, name: f.hinten, lage: 'nach dem Original' },
]);

function fakeFs(dateien) {
  return {
    async stat(p) {
      if (!(p in dateien)) throw new Error('ENOENT');
      return { mtimeMs: 1, size: Buffer.byteLength(dateien[p], 'utf8') };
    },
    async readFile(p) {
      if (!(p in dateien)) throw new Error('ENOENT');
      return dateien[p];
    },
  };
}

// Eine Datenbank mit den Tabellen «Library» und «Loans» und den genannten
// Steckbriefen (Dateiname -> Inhalt).
function datenbank(steckbriefe) {
  const marken = new Map([
    [KOPF, ['table']],
    [LOANS, ['table']],
  ]);
  const dateien = { [KOPF]: TABELLE, [LOANS]: '---\ndb-table:\n---\n' };
  for (const [name, inhalt] of Object.entries(steckbriefe)) {
    const p = path.join(WURZEL, name);
    marken.set(p, ['database']);
    dateien[p] = inhalt;
  }
  return { sicht: { dbKindsPerFile: marken }, fsp: fakeFs(dateien), dateien };
}

// Original plus ein zweiter Steckbrief, der der Vorgabe-Rolle alles erlaubt.
function mitKopie(name, inhalt = OFFEN) {
  return datenbank({ 'Library Database.md': ORIGINAL, [name]: inhalt });
}

const herkunftVon =
  (benutzer = 'max') =>
  () => ({ benutzer, rechner: 'pc' });

function rechteFuerVon(db, benutzer) {
  return erzeugeRechteFuer({
    tabellenSicht: () => ({ status: 'ready', sicht: db.sicht }),
    fsp: db.fsp,
    herkunft: herkunftVon(benutzer),
  });
}

function schutzVon(db, benutzer) {
  return erzeugeDefinitionsSchutz({
    tabellenSicht: () => ({ status: 'ready', meta: { wurzel: WURZEL } }),
    rechteFuer: rechteFuerVon(db, benutzer),
    erweiterungAktiv: () => true,
  });
}

// Die Feld-Beschriftung der Tabelle ändern: verlangt `define` an «Library».
const BESCHRIFTUNG_NEU = TABELLE.replace('label: Title', 'label: Titel');

const deutsch = (key) => (key in DE ? DE[key] : key);

describe('rechteZumSchreiben bei mehreren Steckbriefen (4T-002931, Fälle 1 bis 3)', () => {
  for (const r of REIHENFOLGEN) {
    it(`liefert steckbriefMehrdeutig mit allen Steckbriefen: ${r.fall}, ${r.lage} (4T-002931)`, async () => {
      const db = mitKopie(r.name);
      const antwort = await rechteZumSchreiben({
        sicht: db.sicht,
        fsp: db.fsp,
        herkunft: herkunftVon(),
      });
      expect(antwort).toEqual({
        status: 'steckbriefMehrdeutig',
        steckbriefe: [ORIGINAL_PFAD, path.join(WURZEL, r.name)].sort(),
      });
    });
  }

  it('sperrt auch, wenn jeder einzelne Steckbrief die Änderung erlaubte (4T-002931, AK3)', async () => {
    const db = datenbank({ 'A Database.md': OFFEN, 'Library Database.md': OFFEN });
    const antwort = await rechteZumSchreiben({ sicht: db.sicht, fsp: db.fsp });
    expect(antwort.status).toBe('steckbriefMehrdeutig');
    expect(antwort.steckbriefe).toHaveLength(2);
  });

  it('nennt bei drei Steckbriefen alle drei in Pfad-Reihenfolge (4T-002931)', async () => {
    const db = datenbank({
      'Library Database.md': ORIGINAL,
      'A Database.md': OFFEN,
      'Library Database-1.md': OFFEN,
    });
    const antwort = await rechteZumSchreiben({ sicht: db.sicht, fsp: db.fsp });
    expect(antwort.steckbriefe.map((p) => path.basename(p))).toEqual([
      'A Database.md',
      'Library Database-1.md',
      'Library Database.md',
    ]);
  });

  it('gilt mit genau einem Steckbrief wieder dessen Rechte, ohne Neustart (4T-002931, AK5)', async () => {
    const cache = createDatabaseCatalogCache();
    const zwei = mitKopie('A Database.md');
    const vorher = await rechteZumSchreiben({
      sicht: zwei.sicht,
      fsp: zwei.fsp,
      cache,
      herkunft: herkunftVon(),
    });
    expect(vorher.status).toBe('steckbriefMehrdeutig');
    // Die Kopie ist entfernt: dieselbe Sicht ohne ihre Marke, derselbe Zwischenspeicher.
    zwei.sicht.dbKindsPerFile.delete(path.join(WURZEL, 'A Database.md'));
    const nachher = await rechteZumSchreiben({
      sicht: zwei.sicht,
      fsp: zwei.fsp,
      cache,
      herkunft: herkunftVon(),
    });
    expect(nachher.status).toBe('ready');
    expect(nachher.rolle).toBe('assistant');
    expect(nachher.rechte.Library).toEqual({
      create: false,
      update: true,
      delete: false,
      define: false,
    });
  });
});

describe('Schreib-Schnittstelle bei mehreren Steckbriefen (4T-002931, Fälle 1 bis 3)', () => {
  const auftrag = {
    bereichsWurzel: WURZEL,
    anweisungen: [{ position: 0, tabelle: 'Library.md', art: 'delete', id: 'r-00001' }],
    schritte: [],
    bestaende: new Map(),
  };

  for (const r of REIHENFOLGEN) {
    it(`weist das Löschen ab, das das Original verbietet: ${r.fall}, ${r.lage} (4T-002931)`, async () => {
      const naht = erzeugePruefNaht({
        regeln: [berechtigungRegel],
        rechteFuer: rechteFuerVon(mitKopie(r.name)),
      });
      const { befunde } = await naht(auftrag);
      expect(befunde).toEqual([
        {
          code: 'regelSteckbriefMehrdeutig',
          position: 0,
          tabelle: 'Library.md',
          id: 'r-00001',
          grund: 'steckbriefMehrdeutig',
          steckbriefe: ['Library Database.md', r.name].sort(),
        },
      ]);
    });
  }

  it('sperrt auch die Neuanlage, deren Prüfung dieselbe Antwort liest (4T-002931)', async () => {
    const rechteFuer = rechteFuerVon(mitKopie('A Database.md'));
    expect(leseRechteAntwort(await rechteFuer(WURZEL))).toEqual({
      bestimmt: false,
      grund: 'steckbriefMehrdeutig',
      steckbriefe: [path.join(WURZEL, 'A Database.md'), ORIGINAL_PFAD],
    });
  });

  it('sperrt auch eine Rolle, die in jedem Steckbrief alles darf (4T-002931, AK3)', async () => {
    const naht = erzeugePruefNaht({
      regeln: [berechtigungRegel],
      rechteFuer: rechteFuerVon(mitKopie('A Database.md'), 'vera'),
    });
    const { befunde } = await naht(auftrag);
    expect(befunde.map((b) => b.code)).toEqual(['regelSteckbriefMehrdeutig']);
  });
});

describe('Schutz der Definition bei mehreren Steckbriefen (4T-002931, Fälle 1 bis 3)', () => {
  for (const r of REIHENFOLGEN) {
    it(`weist die geänderte Feld-Beschriftung ab: ${r.fall}, ${r.lage} (4T-002931)`, async () => {
      const urteil = await schutzVon(mitKopie(r.name))({
        pfad: KOPF,
        alterText: TABELLE,
        neuerText: BESCHRIFTUNG_NEU,
      });
      expect(urteil).toEqual({
        abgewiesen: true,
        code: 'defineRechteNichtBestimmbar',
        art: 'tabelle',
        tabelle: 'Library',
        grund: 'steckbriefMehrdeutig',
        steckbriefe: [ORIGINAL_PFAD, path.join(WURZEL, r.name)].sort(),
      });
    });
  }

  it('weist auch die Rolle ab, die in jedem Steckbrief define hat (4T-002931, AK3)', async () => {
    const urteil = await schutzVon(
      mitKopie('A Database.md'),
      'vera',
    )({
      pfad: KOPF,
      alterText: TABELLE,
      neuerText: BESCHRIFTUNG_NEU,
    });
    expect(urteil.abgewiesen).toBe(true);
    expect(urteil.grund).toBe('steckbriefMehrdeutig');
  });

  it('gilt mit genau einem Steckbrief wieder dessen Rechte (4T-002931, AK5)', async () => {
    const urteil = await schutzVon(datenbank({ 'Library Database.md': ORIGINAL }))({
      pfad: KOPF,
      alterText: TABELLE,
      neuerText: BESCHRIFTUNG_NEU,
    });
    expect(urteil).toMatchObject({ abgewiesen: true, code: 'defineNichtErlaubt' });
    const erlaubt = await schutzVon(datenbank({ 'Library Database.md': OFFEN }))({
      pfad: KOPF,
      alterText: TABELLE,
      neuerText: BESCHRIFTUNG_NEU,
    });
    expect(erlaubt).toEqual({ abgewiesen: false, lage: 'erlaubt' });
  });
});

describe('Meldung des Schutzes der Definition (4T-002931, Auflage 3 der Antwort 24)', () => {
  const MEHRDEUTIG = {
    abgewiesen: true,
    code: 'defineRechteNichtBestimmbar',
    art: 'tabelle',
    tabelle: 'Library',
    grund: 'steckbriefMehrdeutig',
    steckbriefe: [path.join(WURZEL, 'A Database.md'), ORIGINAL_PFAD],
  };

  it('wählt bei mehreren Steckbriefen die eigene Meldung mit allen Steckbriefen (4T-002931)', () => {
    expect(schutzMeldung(MEHRDEUTIG)).toEqual({
      schluessel: 'database.schutz.defineSteckbriefMehrdeutig',
      werte: {
        rolle: '',
        tabelle: 'Library',
        steckbriefe: ['A Database.md', 'Library Database.md'],
      },
    });
    const text = abweisungsText(MEHRDEUTIG, deutsch);
    expect(text).toBe(
      DE['database.schutz.defineSteckbriefMehrdeutig'].replace(
        '{steckbriefe}',
        '«A Database.md» und «Library Database.md»',
      ),
    );
    expect(text).not.toContain('{');
  });

  it('verbindet drei Steckbriefe mit Komma und dem «und» der Sprache (4T-002931)', () => {
    const drei = {
      ...MEHRDEUTIG,
      steckbriefe: [...MEHRDEUTIG.steckbriefe, path.join(WURZEL, 'Z$& Database.md')],
    };
    expect(abweisungsText(drei, deutsch)).toContain(
      '«A Database.md», «Library Database.md» und «Z$& Database.md»',
    );
  });

  it('behält bei den übrigen Zuständen die bisherige Meldung (4T-002931)', () => {
    for (const grund of ['indexing', 'steckbriefNichtLesbar', 'steckbriefFehlerhaft']) {
      const urteil = {
        abgewiesen: true,
        code: 'defineRechteNichtBestimmbar',
        tabelle: null,
        grund,
      };
      expect(schutzMeldung(urteil).schluessel, grund).toBe(
        'database.schutz.defineRechteNichtBestimmbar',
      );
      expect(abweisungsText(urteil, deutsch), grund).toBe(
        DE['database.schutz.defineRechteNichtBestimmbar'],
      );
    }
    const verboten = { code: 'defineNichtErlaubt', art: 'tabelle', tabelle: 'Library', rolle: 'r' };
    expect(schutzMeldung(verboten).schluessel).toBe('database.schutz.defineTabelle');
    expect(abweisungsText(verboten, deutsch)).toBe(
      DE['database.schutz.defineTabelle'].replace('{rolle}', 'r').replace('{tabelle}', 'Library'),
    );
  });

  it('führt die eigene Meldung in allen fünf Sprachen mit dem Platzhalter (4T-002931, AK4)', () => {
    for (const code of SPRACHEN) {
      const text = FRAGMENTE[code]['database.schutz.defineSteckbriefMehrdeutig'];
      expect(typeof text, code).toBe('string');
      expect(text, code).toContain('{steckbriefe}');
      expect(text, code).not.toContain('"');
    }
  });
});

describe('Meldung der Schreib-Schnittstelle und der Neuanlage (4T-002931, Auflage 3 der Antwort 24)', () => {
  const PFADE = [path.join(WURZEL, 'A Database.md'), ORIGINAL_PFAD];
  const NAMEN = ['A Database.md', 'Library Database.md'];
  const MEHRDEUTIG = { grund: 'steckbriefMehrdeutig', steckbriefe: PFADE };
  const UEBRIGE = ['indexing', 'oversized', 'steckbriefNichtLesbar', 'steckbriefFehlerhaft'];
  const umgebung = { t: deutsch, hat: (key) => key in DE };
  const LISTE = '«A Database.md» und «Library Database.md»';

  it('wählt bei mehreren Steckbriefen die eigene Meldung mit allen Steckbriefen (4T-002931)', () => {
    expect(rechteMeldung(MEHRDEUTIG, 'regel')).toEqual({
      code: 'regelSteckbriefMehrdeutig',
      schluessel: 'database.auftrag.regelSteckbriefMehrdeutig',
      werte: { grund: 'steckbriefMehrdeutig', steckbriefe: NAMEN },
    });
    expect(rechteMeldung(MEHRDEUTIG, 'auftrag')).toEqual({
      code: 'auftragSteckbriefMehrdeutig',
      schluessel: 'database.auftrag.auftragSteckbriefMehrdeutig',
      werte: { grund: 'steckbriefMehrdeutig', steckbriefe: NAMEN },
    });
    expect(REGEL_LAGEN.steckbriefMehrdeutig).toBe('regelSteckbriefMehrdeutig');
    expect(LAGEN.steckbriefMehrdeutig).toBe('auftragSteckbriefMehrdeutig');
  });

  it('behält bei den übrigen Zuständen die bisherige Meldung (4T-002931)', () => {
    for (const grund of UEBRIGE) {
      expect(rechteMeldung({ grund }, 'regel'), grund).toEqual({
        code: REGEL_LAGEN.rechteNichtBestimmbar,
        schluessel: 'database.auftrag.regelRechteNichtBestimmbar',
        werte: { grund },
      });
      expect(rechteMeldung({ grund }, 'auftrag'), grund).toEqual({
        code: LAGEN.rechteNichtBestimmbar,
        schluessel: 'database.auftrag.auftragRechteNichtBestimmbar',
        werte: { grund },
      });
    }
    // Eine Liste allein macht noch keinen mehrdeutigen Steckbrief.
    expect(rechteMeldung({ grund: 'indexing', steckbriefe: PFADE }, 'regel').code).toBe(
      REGEL_LAGEN.rechteNichtBestimmbar,
    );
  });

  it('setzt die Steckbriefe in den Satz der Schreib-Schnittstelle ein (4T-002931)', () => {
    const befund = {
      code: LAGEN.pruefBefund,
      position: 0,
      tabelle: 'Library.md',
      id: 'r-00001',
      naht: {
        code: 'regelSteckbriefMehrdeutig',
        position: 0,
        tabelle: 'Library.md',
        id: 'r-00001',
        grund: 'steckbriefMehrdeutig',
        steckbriefe: NAMEN,
      },
    };
    expect(loeseLageAuf(befund, umgebung).text).toBe(
      DE['database.auftrag.regelSteckbriefMehrdeutig']
        .replace('{steckbriefe}', LISTE)
        .replace('{tabelle}', 'Library'),
    );
    const neu = loeseLageAuf(
      { code: 'auftragSteckbriefMehrdeutig', tabelle: 'Library.md', steckbriefe: NAMEN },
      umgebung,
    ).text;
    expect(neu).toBe(
      DE['database.auftrag.auftragSteckbriefMehrdeutig']
        .replace('{steckbriefe}', LISTE)
        .replace('{tabelle}', 'Library'),
    );
    const bisher = loeseLageAuf(
      { code: LAGEN.rechteNichtBestimmbar, tabelle: 'Library.md', grund: 'indexing' },
      umgebung,
    ).text;
    expect(bisher).toBe(
      DE['database.auftrag.auftragRechteNichtBestimmbar'].replace('{tabelle}', 'Library'),
    );
  });

  it('weist die Neuanlage mit der eigenen Lage ab und die übrigen Zustände wie bisher (4T-002931)', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-steckbriefe-'));
    try {
      fs.writeFileSync(path.join(wurzel, 'Library.md'), TABELLE, 'utf8');
      const leseKonfig = async () => undefined;
      const sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
      const schnittstelle = (rechteFuer) =>
        erzeugeSchreibSchnittstelle({
          sperrVerwaltung,
          absichtsProtokoll: erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig }),
          wiederanlauf: erzeugeWiederanlauf({
            sperrVerwaltung,
            leseKonfig,
            erweiterungAktiv: () => true,
          }),
          erweiterungAktiv: () => true,
          jetzt: () => '2026-11-26T15:00:00Z',
          herkunft: () => ({ benutzer: 'max', rechner: 'pc' }),
          warteAbstaende: [],
          rechteFuer,
        });
      const mehrdeutig = rechteFuerVon(mitKopie('A Database.md'));
      const vorher = fs.readFileSync(path.join(wurzel, 'Library.md'), 'utf8');
      const ergebnis = await schnittstelle(() => mehrdeutig(WURZEL)).eroeffneNeuanlage(
        wurzel,
        'Library.md',
      );
      expect(ergebnis).toMatchObject({ ok: false, code: 'auftragSteckbriefMehrdeutig' });
      expect(ergebnis.lagen[0]).toMatchObject({
        tabelle: 'Library.md',
        grund: 'steckbriefMehrdeutig',
        steckbriefe: NAMEN,
      });
      for (const grund of UEBRIGE) {
        const offen = await schnittstelle(async () => ({ status: grund })).eroeffneNeuanlage(
          wurzel,
          'Library.md',
        );
        expect(offen, grund).toMatchObject({ ok: false, code: LAGEN.rechteNichtBestimmbar });
        expect(offen.lagen[0], grund).toMatchObject({ tabelle: 'Library.md', grund });
        expect(offen.lagen[0].steckbriefe, grund).toBeUndefined();
      }
      expect(fs.readFileSync(path.join(wurzel, 'Library.md'), 'utf8')).toBe(vorher);
    } finally {
      fs.rmSync(wurzel, { recursive: true, force: true });
    }
  });

  it('meldet an der Schreib-Schnittstelle die übrigen Zustände wie bisher (4T-002931)', async () => {
    for (const grund of UEBRIGE) {
      const naht = erzeugePruefNaht({
        regeln: [berechtigungRegel],
        rechteFuer: async () => ({ status: grund }),
      });
      const { befunde } = await naht({
        bereichsWurzel: WURZEL,
        anweisungen: [{ position: 0, tabelle: 'Library.md', art: 'delete', id: 'r-00001' }],
        schritte: [],
        bestaende: new Map(),
      });
      expect(befunde, grund).toEqual([
        {
          code: REGEL_LAGEN.rechteNichtBestimmbar,
          position: 0,
          tabelle: 'Library.md',
          id: 'r-00001',
          grund,
        },
      ]);
    }
  });

  it('führt beide Meldungen in allen fünf Sprachen mit den Platzhaltern (4T-002931, AK4)', () => {
    for (const code of SPRACHEN) {
      for (const key of [
        'database.auftrag.regelSteckbriefMehrdeutig',
        'database.auftrag.auftragSteckbriefMehrdeutig',
      ]) {
        const text = FRAGMENTE[code][key];
        expect(typeof text, `${code} ${key}`).toBe('string');
        expect(text, `${code} ${key}`).toContain('{steckbriefe}');
        expect(text, `${code} ${key}`).toContain('{tabelle}');
        expect(text, `${code} ${key}`).not.toContain('"');
      }
    }
  });
});

describe('Lese-Kanäle bei mehreren Steckbriefen (4T-002931, AK3)', () => {
  const GESPERRT = { create: false, update: false, delete: false, define: false };

  for (const r of REIHENFOLGEN) {
    it(`zeigen keine Rechte, die das Schreiben verweigert: ${r.fall}, ${r.lage} (4T-002931)`, async () => {
      const db = mitKopie(r.name);
      const sicht = await rechteDerSicht({ sicht: db.sicht, fsp: db.fsp, herkunft: herkunftVon() });
      expect(sicht.rechte).toEqual({ Library: GESPERRT, Loans: GESPERRT });
      expect(sicht.eigeneRolle.rolle).toBe(null);
      const tabelle = await rolleUndRechteDerTabelle({
        sicht: db.sicht,
        fsp: db.fsp,
        herkunft: herkunftVon(),
        tabellenPfad: KOPF,
      });
      expect(tabelle).toEqual({ rolle: null, rechte: GESPERRT, steckbriefMehrdeutig: true });
    });
  }

  it('lässt den Überblick lesbar und sperrt seine Rechte (4T-002931)', async () => {
    const db = mitKopie('A Database.md');
    const u = await katalogUeberblick({
      sicht: db.sicht,
      status: 'ready',
      fsp: db.fsp,
      cache: createDatabaseCatalogCache(),
      herkunft: herkunftVon(),
    });
    expect(u.tabellen.map((t) => t.name)).toEqual(['Library', 'Loans']);
    for (const t of u.tabellen) expect(t.rechte, t.name).toEqual(GESPERRT);
    expect(u.eigeneRolle).toBe(null);
    expect(u.steckbrief).not.toBe(null);
  });

  it('nennt im Hinweis alle Steckbriefe und den Weg zur Auflösung (4T-002931, AK4)', async () => {
    const db = mitKopie('A Database.md');
    const u = await katalogUeberblick({
      sicht: db.sicht,
      status: 'ready',
      fsp: db.fsp,
      cache: createDatabaseCatalogCache(),
      herkunft: herkunftVon(),
    });
    const hinweise = u.hints.filter((h) => h.code === 'duplicateDatabase');
    expect(hinweise).toHaveLength(1);
    expect(hinweise[0].expected).toEqual(['A Database.md', 'Library Database.md']);
    const satz = hinweisSatz(hinweise[0], deutsch);
    expect(satz).toContain('A Database.md, Library Database.md');
    expect(satz).not.toContain('{');
    for (const code of SPRACHEN) {
      const text = FRAGMENTE[code]['database.hint.duplicateDatabase'];
      expect(text, code).toContain('{expected}');
      expect(text, code).not.toContain('"');
    }
  });

  it('bleibt mit genau einem Steckbrief bei dessen Rechten (4T-002931, AK5)', async () => {
    const db = datenbank({ 'Library Database.md': ORIGINAL });
    const sicht = await rechteDerSicht({ sicht: db.sicht, fsp: db.fsp, herkunft: herkunftVon() });
    expect(sicht.eigeneRolle.rolle).toBe('assistant');
    expect(sicht.rechte.Library.update).toBe(true);
  });
});

// Zweitblick Runde 1 Nr. 3 und 4: gleichnamige Steckbriefe in verschiedenen
// Ordnern bleiben unterscheidbar, und ein `$` im Dateinamen bleibt Text.
describe('Namen der Steckbriefe in den Meldungen (4T-002931, AK4)', () => {
  const ARCHIV = path.join(WURZEL, 'Archiv', 'Library Database.md');

  it('nennt Dateinamen und bei gleichem Namen den Pfad ab dem gemeinsamen Ordner', () => {
    expect(steckbriefNamen([path.join(WURZEL, 'A Database.md'), ORIGINAL_PFAD])).toEqual([
      'A Database.md',
      'Library Database.md',
    ]);
    expect(steckbriefNamen([ARCHIV, ORIGINAL_PFAD])).toEqual([
      'Archiv/Library Database.md',
      'Library Database.md',
    ]);
    expect(
      steckbriefNamen([
        path.join(WURZEL, 'x', 'Library Database.md'),
        path.join(WURZEL, 'y', 'Library Database.md'),
      ]),
    ).toEqual(['x/Library Database.md', 'y/Library Database.md']);
  });

  it('unterscheidet gleichnamige Steckbriefe in Hinweis, Schutz und Schreib-Schnittstelle', async () => {
    const db = datenbank({
      'Library Database.md': ORIGINAL,
      [path.join('Archiv', 'Library Database.md')]: OFFEN,
    });
    const u = await katalogUeberblick({
      sicht: db.sicht,
      status: 'ready',
      fsp: db.fsp,
      cache: createDatabaseCatalogCache(),
      herkunft: herkunftVon(),
    });
    const NAMEN = ['Archiv/Library Database.md', 'Library Database.md'];
    expect(u.hints.find((h) => h.code === 'duplicateDatabase').expected).toEqual(NAMEN);
    const zustand = { grund: 'steckbriefMehrdeutig', steckbriefe: [ARCHIV, ORIGINAL_PFAD] };
    expect(rechteMeldung(zustand, 'regel').werte.steckbriefe).toEqual(NAMEN);
    expect(
      schutzMeldung({ ...zustand, code: 'defineRechteNichtBestimmbar', tabelle: 'Library' }).werte
        .steckbriefe,
    ).toEqual(NAMEN);
  });

  it('setzt einen Dateinamen mit `$` wörtlich in den Hinweis ein', () => {
    for (const name of ['Z$& Database.md', "Z$' Database.md", 'Z$$ Database.md']) {
      const satz = hinweisSatz(
        baueHinweis('duplicateDatabase', -1, null, [name, 'Library Database.md']),
        deutsch,
      );
      expect(satz).toContain(`${name}, Library Database.md`);
    }
  });
});
