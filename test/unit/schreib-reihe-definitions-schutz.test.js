// 4T-002906 (Story 4S-001088, Epic 3E-000451): Prüfungen des Definitions-Schutzes
// im zentralen Schreib-Baustein src/main/documents/schreib-reihe.js.
//
// Die Prüfung läuft an der realen Konstellation nach dem Vorbild von
// test/unit/db-definitions-schutz.test.js: der echte Schutz
// (`erzeugeDefinitionsSchutz`) mit der Rechte-Funktion der Verdrahtung
// (`erzeugeRechteFuer`) über einem gelesenen Steckbrief, der echte Baustein und
// echte Dateien im Temp-Ordner. Nachgebaut sind nur die Sicht des Index und der
// Datei-Zugang der Rechte-Funktion.
//
// Die Module werden über `createRequire` geladen, damit Prüfung und Baustein
// dasselbe Modul-Objekt des gemeinsamen Schreibwegs sehen (Zählung der Lesungen).
//
// Ohne Oberfläche; jeder Fall räumt seinen Ordner. Keine Aussage wartet auf
// eine feste Zeit.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const reihe = require('../../src/main/documents/schreib-reihe.js');
const atomicWrite = require('../../src/main/documents/atomic-write.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const {
  erzeugeDefinitionsSchutz,
  abweisungsText,
} = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');
const DE = require('../../src/i18n/fragments/de/database.json');

const {
  inDerReihe,
  ersetzeVerglichen,
  ersetzeTeileVerglichen,
  mitErneutemVersuch,
  setzeDefinitionsPruefung,
  _tafelGroesse,
  _ruecksetzenFuerPruefungen,
} = reihe;

// Trennzeichen der Teil-Namen (U+2022), als Escape gegen unsichtbare Zeichen.
const TEIL = '•part-00002';

const TABELLE = [
  '---',
  'title: Library',
  'db-table:',
  '  name: Library',
  '  fields:',
  '    - name: title',
  '      type: string',
  '      label: Title',
  '    - name: pages',
  '      type: number',
  '      label: Pages',
  '  key: title',
  '  lastId: 1',
  '---',
  '',
  '# Library',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| 224',
  '```',
  '',
].join('\n');

const LOANS = '---\ndb-table:\n  name: Loans\n---\n';

// assistant: `define` nur an Loans; librarian: alles; verwalter: `define` an allen.
const STECKBRIEF = [
  '---',
  'db-database:',
  '  name: Library',
  '  roles:',
  '    librarian: all',
  '    assistant:',
  '      Library: [update]',
  '      Loans: [create, update, delete, define]',
  '    verwalter:',
  '      all: [define]',
  '  defaultRole: assistant',
  '  users:',
  '    anna: librarian',
  '    vera: verwalter',
  '---',
  '',
  '# Library Database',
  '',
].join('\n');

let wurzel;
let kopf;
let loans;
let datenbank;

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-reihe-defschutz-'));
  kopf = path.join(wurzel, 'Library.md');
  loans = path.join(wurzel, 'Loans.md');
  datenbank = path.join(wurzel, 'Library Database.md');
  fs.writeFileSync(kopf, TABELLE, 'utf8');
  fs.writeFileSync(loans, LOANS, 'utf8');
  fs.writeFileSync(datenbank, STECKBRIEF, 'utf8');
  _ruecksetzenFuerPruefungen();
});

afterEach(async () => {
  try {
    await vi.waitFor(() => expect(_tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    vi.restoreAllMocks();
    _ruecksetzenFuerPruefungen();
    fs.rmSync(wurzel, { recursive: true, force: true });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');

const ersetze = (text, alt, neu) => {
  expect(text).toContain(alt);
  return text.replace(alt, neu);
};

// Der echte Schutz mit der Rechte-Funktion der Verdrahtung; der Steckbrief
// kommt aus der Datei im Temp-Ordner. `zaehler.rechte` zählt das Lesen der
// Rechte, `zaehler.fragen` die Aufrufe des Schutzes durch den Baustein.
function schutzEinhaengen({ benutzer = 'max', status = 'ready', zaehler = null } = {}) {
  const marken = new Map([
    [kopf, ['table']],
    [loans, ['table']],
    [datenbank, ['database']],
  ]);
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: () => ({ status: 'ready', sicht: { dbKindsPerFile: marken } }),
    fsp: fs.promises,
    herkunft: () => ({ benutzer, rechner: 'pc' }),
  });
  const schutz = erzeugeDefinitionsSchutz({
    tabellenSicht: () => ({ status, meta: status === 'ready' ? { wurzel } : null }),
    rechteFuer: async (...args) => {
      if (zaehler) zaehler.rechte += 1;
      return rechteFuer(...args);
    },
    erweiterungAktiv: () => true,
  });
  setzeDefinitionsPruefung(async (frage) => {
    if (zaehler) zaehler.fragen.push(frage);
    return schutz(frage);
  });
}

const neuerZaehler = () => ({ rechte: 0, fragen: [] });

// Ändert den Definitions-Anteil der Tabelle: ein neues Feld.
const mitNeuemFeld = (text) =>
  ersetze(
    text,
    '  key: title',
    '    - name: year\n      type: number\n      label: Year\n  key: title',
  );

describe('Definitions-Schutz im Baustein: Tabelle (4T-002906, AK1, AK2)', () => {
  it('weist eine Rolle ohne define ab, die Datei bleibt, kein erneuter Versuch (4T-002906)', async () => {
    schutzEinhaengen({ benutzer: 'max' });
    let gelesen = 0;
    let geschrieben = 0;
    const ergebnis = await inDerReihe(kopf, () =>
      mitErneutemVersuch({
        lesen: () => {
          gelesen += 1;
          return lies(kopf);
        },
        planen: (stand) => mitNeuemFeld(stand),
        schreiben: (plan, stand) => {
          geschrieben += 1;
          return ersetzeVerglichen(kopf, plan, { erwartet: stand });
        },
      }),
    );
    expect(ergebnis).toEqual({
      ok: false,
      reason: 'definitionAbgewiesen',
      urteil: {
        abgewiesen: true,
        code: 'defineNichtErlaubt',
        art: 'tabelle',
        tabelle: 'Library',
        rolle: 'assistant',
      },
    });
    expect(lies(kopf)).toBe(TABELLE);
    expect([gelesen, geschrieben]).toEqual([1, 1]);
    // Der Weg bildet den Satz mit dem bestehenden Wortlaut der Abweisung.
    expect(abweisungsText(ergebnis.urteil, (k) => DE[k])).toBe(
      DE['database.schutz.defineTabelle']
        .replace('{rolle}', 'assistant')
        .replace('{tabelle}', 'Library'),
    );
  });

  it('lässt eine Rolle mit define die Definition ändern (4T-002906)', async () => {
    schutzEinhaengen({ benutzer: 'anna' });
    const neu = mitNeuemFeld(TABELLE);
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeVerglichen(kopf, neu, { erwartet: TABELLE }),
    );
    expect(ergebnis.ok).toBe(true);
    expect(lies(kopf)).toBe(neu);
  });

  it('prüft auch ohne erwarteten Stand gegen den vorgefundenen Stand (4T-002906)', async () => {
    schutzEinhaengen({ benutzer: 'max' });
    const ergebnis = await inDerReihe(kopf, () => ersetzeVerglichen(kopf, mitNeuemFeld(TABELLE)));
    expect(ergebnis.reason).toBe('definitionAbgewiesen');
    expect(lies(kopf)).toBe(TABELLE);
  });

  it('legt einen Inhalt als Puffer als Text aus (4T-002906)', async () => {
    schutzEinhaengen({ benutzer: 'max' });
    const puffer = Buffer.from(mitNeuemFeld(TABELLE), 'utf8');
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeVerglichen(kopf, puffer, { erwartet: TABELLE }),
    );
    expect(ergebnis.urteil.code).toBe('defineNichtErlaubt');
    expect(lies(kopf)).toBe(TABELLE);
  });

  it('meldet einen Zusammenstoß vor dem Schutz und fragt ihn dann nicht (4T-002906)', async () => {
    const zaehler = neuerZaehler();
    schutzEinhaengen({ benutzer: 'max', zaehler });
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeVerglichen(kopf, mitNeuemFeld(TABELLE), { erwartet: 'ein anderer Stand' }),
    );
    expect(ergebnis).toEqual({ ok: false, reason: 'conflict' });
    expect(zaehler.fragen).toHaveLength(0);
  });
});

describe('Definitions-Schutz im Baustein: Steckbrief (4T-002906, AK2)', () => {
  const mitNeuerRolle = (text) =>
    ersetze(text, '  defaultRole: assistant', '    gast: {}\n  defaultRole: assistant');

  it('verlangt define an allen Tabellen: define nur an einer reicht nicht (4T-002906)', async () => {
    schutzEinhaengen({ benutzer: 'max' });
    const ergebnis = await inDerReihe(datenbank, () =>
      ersetzeVerglichen(datenbank, mitNeuerRolle(STECKBRIEF), { erwartet: STECKBRIEF }),
    );
    expect(ergebnis.reason).toBe('definitionAbgewiesen');
    expect(ergebnis.urteil).toMatchObject({
      code: 'defineNichtErlaubt',
      art: 'steckbrief',
      tabelle: 'Library',
      rolle: 'assistant',
    });
    expect(lies(datenbank)).toBe(STECKBRIEF);
  });

  it('lässt eine Rolle mit define an allen Tabellen den Steckbrief ändern (4T-002906)', async () => {
    schutzEinhaengen({ benutzer: 'vera' });
    const neu = mitNeuerRolle(STECKBRIEF);
    const ergebnis = await inDerReihe(datenbank, () =>
      ersetzeVerglichen(datenbank, neu, { erwartet: STECKBRIEF }),
    );
    expect(ergebnis.ok).toBe(true);
    expect(lies(datenbank)).toBe(neu);
  });
});

describe('Definitions-Schutz im Baustein: ohne Definitions-Anteil (4T-002906)', () => {
  it('liest für eine Datei ohne Behälter keine Rechte (4T-002906)', async () => {
    const zaehler = neuerZaehler();
    schutzEinhaengen({ benutzer: 'max', zaehler });
    const notiz = path.join(wurzel, 'Notiz.md');
    fs.writeFileSync(notiz, '# Notiz\n', 'utf8');
    const ergebnis = await inDerReihe(notiz, () =>
      ersetzeVerglichen(notiz, '# Notiz\n\nmehr\n', { erwartet: '# Notiz\n' }),
    );
    expect(ergebnis.ok).toBe(true);
    expect(zaehler.fragen).toHaveLength(1);
    expect(zaehler.rechte).toBe(0);
  });

  it('liest bei einer Änderung nur an lastId keine Rechte und schreibt (4T-002906)', async () => {
    const zaehler = neuerZaehler();
    schutzEinhaengen({ benutzer: 'max', zaehler });
    const neu = ersetze(TABELLE, '  lastId: 1', '  lastId: 2');
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeVerglichen(kopf, neu, { erwartet: TABELLE }),
    );
    expect(ergebnis.ok).toBe(true);
    expect(lies(kopf)).toBe(neu);
    expect(zaehler.rechte).toBe(0);
  });
});

describe('Definitions-Schutz im Baustein: Rechte nicht bestimmbar (4T-002906)', () => {
  it('weist nur bei geänderter Definition ab (4T-002906)', async () => {
    schutzEinhaengen({ benutzer: 'anna', status: 'building' });
    const abgewiesen = await inDerReihe(kopf, () =>
      ersetzeVerglichen(kopf, mitNeuemFeld(TABELLE), { erwartet: TABELLE }),
    );
    expect(abgewiesen.urteil).toMatchObject({
      abgewiesen: true,
      code: 'defineRechteNichtBestimmbar',
      grund: 'building',
    });
    expect(lies(kopf)).toBe(TABELLE);

    const nurDaten = ersetze(TABELLE, '| 224', '| 225');
    const erlaubt = await inDerReihe(kopf, () =>
      ersetzeVerglichen(kopf, nurDaten, { erwartet: TABELLE }),
    );
    expect(erlaubt.ok).toBe(true);
    expect(lies(kopf)).toBe(nurDaten);
  });
});

describe('Definitions-Schutz im Baustein: geteiltes Dokument (4T-002906, Plan 3)', () => {
  it('ein abgewiesener Teil verhindert das Schreiben aller Teile (4T-002906)', async () => {
    schutzEinhaengen({ benutzer: 'max' });
    const teil = path.join(wurzel, `Library${TEIL}.md`);
    fs.writeFileSync(teil, 'Teil zwei\n', 'utf8');
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeTeileVerglichen([
        { pfad: teil, inhalt: 'Teil zwei, geändert\n', erwartet: 'Teil zwei\n' },
        { pfad: kopf, inhalt: mitNeuemFeld(TABELLE), erwartet: TABELLE },
      ]),
    );
    expect(ergebnis).toMatchObject({ ok: false, reason: 'definitionAbgewiesen', pfad: kopf });
    expect([lies(kopf), lies(teil)]).toEqual([TABELLE, 'Teil zwei\n']);
  });
});

describe('Definitions-Schutz im Baustein: genau ein Aufruf, unverändertes Urteil (4T-002906, AK1)', () => {
  it('fragt je Datei genau einmal und liest dafür genau einmal (4T-002906)', async () => {
    const zaehler = neuerZaehler();
    schutzEinhaengen({ benutzer: 'anna', zaehler });
    const lesungen = vi.spyOn(atomicWrite, 'pruefeVorgefundenenStand');
    const neu = mitNeuemFeld(TABELLE);
    await inDerReihe(kopf, () => ersetzeVerglichen(kopf, neu, { erwartet: TABELLE }));
    expect(zaehler.fragen).toEqual([{ pfad: kopf, alterText: TABELLE, neuerText: neu }]);
    expect(lesungen).toHaveBeenCalledTimes(1);

    const teil = path.join(wurzel, `Library${TEIL}.md`);
    fs.writeFileSync(teil, 'zwei\n', 'utf8');
    zaehler.fragen.length = 0;
    lesungen.mockClear();
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeTeileVerglichen([
        { pfad: kopf, inhalt: TABELLE, erwartet: neu },
        { pfad: teil, inhalt: 'zwei, neu\n', erwartet: 'zwei\n' },
      ]),
    );
    expect(ergebnis.ok).toBe(true);
    expect(zaehler.fragen.map((f) => f.pfad)).toEqual([kopf, teil]);
    expect(lesungen).toHaveBeenCalledTimes(2);
  });

  it('reicht ein Urteil mit weiteren Feldern unverändert durch (4T-002906)', async () => {
    const urteil = {
      abgewiesen: true,
      code: 'defineRechteNichtBestimmbar',
      grund: 'steckbriefMehrdeutig',
      steckbriefe: ['a.md', 'b.md'],
    };
    setzeDefinitionsPruefung(() => urteil);
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeVerglichen(kopf, 'neu', { erwartet: TABELLE }),
    );
    expect(ergebnis.urteil).toBe(urteil);
    expect(lies(kopf)).toBe(TABELLE);
  });

  it('übergibt einer neuen Datei den alten Text null (4T-002906)', async () => {
    const fragen = [];
    setzeDefinitionsPruefung((frage) => {
      fragen.push(frage);
      return { abgewiesen: false };
    });
    const neu = path.join(wurzel, 'Neu.md');
    const ergebnis = await inDerReihe(neu, () => ersetzeVerglichen(neu, 'Inhalt\n'));
    expect(ergebnis.ok).toBe(true);
    expect(fragen).toEqual([{ pfad: neu, alterText: null, neuerText: 'Inhalt\n' }]);
  });
});

describe('Vorgefundener Stand des gemeinsamen Schreibwegs (4T-002906, Plan 2)', () => {
  it('liefert den gelesenen Text, liest ohne erwarteten Stand aber nur auf Wunsch (4T-002906)', async () => {
    const lesen = vi.spyOn(saveGuard, 'readDiskState');
    expect(await atomicWrite.pruefeVorgefundenenStand(kopf)).toEqual({ ok: true });
    const ohneWunsch = lesen.mock.calls.length;
    expect(await atomicWrite.pruefeVorgefundenenStand(kopf, TABELLE)).toEqual({
      ok: true,
      text: TABELLE,
    });
    expect(await atomicWrite.pruefeVorgefundenenStand(kopf, undefined, { lesen: true })).toEqual({
      ok: true,
      text: TABELLE,
    });
    expect(
      await atomicWrite.pruefeVorgefundenenStand(path.join(wurzel, 'fehlt.md'), undefined, {
        lesen: true,
      }),
    ).toEqual({ ok: true, text: null });
    expect(await atomicWrite.pruefeVorgefundenenStand(kopf, 'anders')).toEqual({
      ok: false,
      reason: 'conflict',
    });
    expect(ohneWunsch).toBe(0);
  });
});

describe('Definitions-Schutz im Baustein: die Verdrahtung (4T-002906)', () => {
  it('hängt beim Programmstart das eine Schutz-Objekt ein (4T-002906)', () => {
    const verdrahtung = fs.readFileSync(
      path.join(__dirname, '../../src/main/app/wiring.js'),
      'utf8',
    );
    expect(verdrahtung.match(/erzeugeDefinitionsSchutz\(/g)).toHaveLength(1);
    expect(verdrahtung.match(/setzeDefinitionsPruefung\(/g)).toHaveLength(1);
    // 4T-002878: über `mitBereichsWurzel`, das Wegen ohne Fenster die Wurzel ergänzt.
    expect(verdrahtung).toContain(
      'setzeDefinitionsPruefung(mitBereichsWurzel(definitionsSchutz, () => appRegistry.areaRoots()));',
    );
  });
});
