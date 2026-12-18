// 4T-002854 (Epic 3E-000268, AK1): Listen der Datenbank, deren Länge mit den
// Daten wächst, werden ohne Spreizen angefügt.
//
// `ziel.push(...liste)` übergibt jeden Eintrag als eigenes Argument eines
// Aufrufs; ab etwa 125 000 Einträgen bricht Node mit «Maximum call stack size
// exceeded» ab. Je Stelle ein Fall mit 200 000 Einträgen über den Einstieg ihres
// Moduls: Löschen eines Feldes (entfernte Werte je Datensatz), Verwendungsnachweis
// eines Datensatzes (je verweisendem Datensatz) und Konsistenz-Prüfung (Kennungs-
// Dubletten, Karteikarten, alle Befunde einer Tabelle und unbekannte Feld-Namen in
// Abfragen, je Dokument), dazu die Datensätze einer neuen Tabelle aus einem
// Datenbank-Paket. Die Kennungs-Dubletten prüfen zugleich, dass die Stelle
// eines Befunds nicht mehr je Dublette in der ganzen Liste gesucht wird; das war
// quadratisch und bei 200 000 Datensätzen unbrauchbar.
//
// **Gelesen wird aus dem Speicher.** Der Dateizugriff trägt allein `readFile`
// über eine Karte Pfad → Text; die Sicht des Index ist ein Fake wie in den
// Nachbarn (`db-konsistenz-pruefung.test.js`). Der Bereich ist trotzdem ein
// echter, leerer Temp-Ordner, weil das Lesen der Karteikarten den Ordner der
// Kartei-Tabelle auflistet.
//
// Vorbild der Behebung und des Falls: 4T-002635 in `db-regel-schluessel.test.js`
// («Schlüssel-Regel: sehr viele Befunde»).
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  KONSISTENZ_BEFUNDE,
  pruefeKonsistenz,
} from '../../src/main/database/konsistenz-pruefung.js';
import { verwendungDesDatensatzes } from '../../src/main/database/verwendungsnachweis.js';
import { planeLoeschen } from '../../src/main/database/schema-loeschen-plan.js';
import { datensaetzeDerLieferung } from '../../src/main/database/paket-aktualisieren-neue-tabellen.js';
import { SCHEMA_ARTEN } from '../../src/main/database/schema-auftrag-plan.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { kennungFuer } from '../../src/shared/database/record-identity.js';
import { RECHEN_ZEITLIMIT } from '../zeitlimits.js';

// Mehr Einträge, als Node als Argumente eines Aufrufs verkraftet.
const VIELE = 200000;

// --- Aufbau ----------------------------------------------------------------------------------

let tmpDirs = [];

afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-spreizung-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

// Ein Dateizugriff, der nur lesen kann, über die Texte im Speicher.
function speicher(texte) {
  return {
    readFile: async (pfad) => {
      if (!texte.has(pfad)) {
        const fehler = new Error(`ENOENT: ${pfad}`);
        fehler.code = 'ENOENT';
        throw fehler;
      }
      return texte.get(pfad);
    },
  };
}

// Die Tabellen-Sicht: Kopf-Dateien mit der Marke `table`, dazu alle Dokumente.
function sicht(tabellen, dokumente = []) {
  const files = new Map();
  for (const p of tabellen) files.set(p, {});
  for (const p of dokumente) files.set(p, {});
  return { dbKindsPerFile: new Map(tabellen.map((p) => [p, ['table']])), files };
}

// Eine ungeteilte Tabelle; `zeilen` sind die Zeilen ihres Datensatz-Blocks.
function tabellenText(definition, zeilen) {
  const alle = ['---', 'db-table:', ...definition, '---', '', '```perspective-records'];
  for (const zeile of zeilen) alle.push(zeile);
  alle.push('```', '');
  return alle.join('\n');
}

// Die Zeilen von `anzahl` Datensätzen; `zellen(n)` liefert die Zell-Texte des n-ten.
function datensatzZeilen(anzahl, zellen) {
  const zeilen = [];
  for (let n = 1; n <= anzahl; n++) {
    zeilen.push(`|- id="${kennungFuer(n)}"`);
    for (const zelle of zellen(n)) zeilen.push(`| ${zelle}`);
  }
  return zeilen;
}

const ERSTE = kennungFuer(1);
const LETZTE = kennungFuer(VIELE);

// Der Name eines Dokuments, sortierbar nach seiner Nummer.
const dokumentName = (n) => `Notiz-${String(n).padStart(6, '0')}.md`;

// --- Löschen eines Feldes --------------------------------------------------------------------

// Gelesen mit den neuen Feldern trägt jeder Datensatz den Hinweis der überzähligen
// Zelle; der Fall hält deshalb zugleich fest, dass der Schreibweg die Hinweise nicht
// je Datensatz durchsucht (4T-002854, `befundPositionen` in `record-write.js`).
describe('Feld löschen: sehr viele entfernte Werte (4T-002854)', () => {
  it(
    'meldet 200 000 entfernte Werte einer Tabelle mit 200 000 Datensätzen',
    async () => {
      const wurzel = bereich();
      const kopf = path.join(wurzel, 'Gross.md');
      const text = tabellenText(
        ['  fields:', '    - name: a', '    - name: b', `  lastId: ${VIELE}`],
        datensatzZeilen(VIELE, (n) => [`A-${n}`, `B-${n}`]),
      );
      const bestand = await leseTabellenBestand(speicher(new Map([[kopf, text]])), kopf, 'Gross');
      expect(bestand.ok).toBe(true);
      const plan = planeLoeschen({ bestand, schritt: { art: SCHEMA_ARTEN.loeschen, name: 'b' } });
      expect(plan.ok).toBe(true);
      expect(plan.entfernteWerte).toHaveLength(VIELE);
      expect(plan.loeschen.werte).toBe(VIELE);
      expect(plan.entfernteWerte[0]).toEqual({ kennung: ERSTE, feld: 'b', wert: 'B-1' });
      expect(plan.entfernteWerte[VIELE - 1]).toEqual({
        kennung: LETZTE,
        feld: 'b',
        wert: `B-${VIELE}`,
      });
    },
    RECHEN_ZEITLIMIT,
  );
});

// --- Verwendungsnachweis eines Datensatzes ---------------------------------------------------

describe('Verwendungsnachweis: sehr viele verweisende Datensätze (4T-002854)', () => {
  it(
    'nennt 200 000 Datensätze, die auf denselben Datensatz zeigen',
    async () => {
      const wurzel = bereich();
      const ziel = path.join(wurzel, 'Ziel.md');
      const quelle = path.join(wurzel, 'Quelle.md');
      const texte = new Map([
        [
          ziel,
          tabellenText(
            ['  fields:', '    - name: name', '  lastId: 1'],
            ['|- id="r-00001"', '| A'],
          ),
        ],
        [
          quelle,
          tabellenText(
            [
              '  fields:',
              '    - name: ziel',
              '      type: record',
              '      options:',
              '        table: Ziel',
              `  lastId: ${VIELE}`,
            ],
            datensatzZeilen(VIELE, () => [ERSTE]),
          ),
        ],
      ]);
      const ergebnis = await verwendungDesDatensatzes({
        fsp: speicher(texte),
        wurzel,
        sicht: sicht([ziel, quelle]),
        tabelle: 'Ziel',
        kennung: ERSTE,
      });
      expect(ergebnis.status).toBe('ready');
      expect(ergebnis.datensaetze).toHaveLength(VIELE);
      expect(ergebnis.datensaetze[0]).toMatchObject({ pfad: quelle, feld: 'ziel', kennung: ERSTE });
      expect(ergebnis.datensaetze[VIELE - 1]).toMatchObject({
        pfad: quelle,
        feld: 'ziel',
        kennung: LETZTE,
      });
    },
    RECHEN_ZEITLIMIT,
  );
});

// --- Konsistenz-Prüfung ----------------------------------------------------------------------

function nurCode(ergebnis, code) {
  return ergebnis.befunde.filter((b) => b.code === code);
}

describe('Konsistenz-Prüfung: sehr viele Befunde (4T-002854)', () => {
  it(
    'meldet 200 000 Kennungs-Dubletten in einer Datei, jede an ihrem ersten Vorkommen',
    async () => {
      const wurzel = bereich();
      const kopf = path.join(wurzel, 'Doppelt.md');
      // Jede Kennung zweimal hintereinander, das erste Vorkommen mit «erste».
      const zeilen = [];
      for (let n = 1; n <= VIELE; n++)
        for (const wert of ['erste', 'zweite'])
          zeilen.push(`|- id="${kennungFuer(n)}"`, `| ${wert}`);
      const text = tabellenText(['  fields:', '    - name: name', `  lastId: ${VIELE}`], zeilen);
      const ergebnis = await pruefeKonsistenz({
        fsp: speicher(new Map([[kopf, text]])),
        wurzel,
        sicht: sicht([kopf]),
        tabelle: 'Doppelt',
      });
      expect(ergebnis.status).toBe('ready');
      const befunde = nurCode(ergebnis, KONSISTENZ_BEFUNDE.kennungDoppelt);
      expect(befunde).toHaveLength(VIELE);
      expect(ergebnis.befunde).toHaveLength(VIELE);
      // Der erste Datensatz steht in Datei-Zeile 9, nach sechs Zeilen Kopf, der
      // Leerzeile und dem Zaun; je Kennung folgen vier Zeilen.
      expect(befunde[0]).toMatchObject({ id: ERSTE, kennungen: [ERSTE], zeile: 9 });
      expect(befunde[VIELE - 1]).toMatchObject({
        id: LETZTE,
        kennungen: [LETZTE],
        zeile: 9 + (VIELE - 1) * 4,
      });
      expect(ergebnis.tabellen[0]).toMatchObject({ datensaetze: VIELE, befunde: VIELE });
    },
    RECHEN_ZEITLIMIT,
  );

  it(
    'meldet 200 000 Karteikarten ohne Kennung im Ordner einer Kartei-Tabelle',
    async () => {
      const wurzel = bereich();
      const kopf = path.join(wurzel, 'Autoren.md');
      const texte = new Map([
        [
          kopf,
          [
            '---',
            'db-table:',
            '  storage: cards',
            '  fields:',
            '    - name: name',
            '  lastId: 0',
            '---',
            '',
          ].join('\n'),
        ],
      ]);
      const dokumente = [];
      for (let n = 1; n <= VIELE; n++) {
        const pfad = path.join(wurzel, dokumentName(n));
        texte.set(pfad, ['---', `name: Notiz ${n}`, '---', '', 'Freier Text.', ''].join('\n'));
        dokumente.push(pfad);
      }
      const ergebnis = await pruefeKonsistenz({
        fsp: speicher(texte),
        wurzel,
        sicht: sicht([kopf], dokumente),
        tabelle: 'Autoren',
      });
      expect(ergebnis.status).toBe('ready');
      const befunde = nurCode(ergebnis, KONSISTENZ_BEFUNDE.karteiOhneKennung);
      expect(befunde).toHaveLength(VIELE);
      expect(ergebnis.befunde).toHaveLength(VIELE);
      expect(befunde[0]).toMatchObject({ datei: dokumente[0], wert: 'Notiz-000001' });
      expect(befunde[VIELE - 1]).toMatchObject({
        datei: dokumente[VIELE - 1],
        wert: path.basename(dokumentName(VIELE), '.md'),
      });
    },
    RECHEN_ZEITLIMIT,
  );

  it(
    'meldet 200 000 Typ-Befunde einer Tabelle, je Datensatz einen',
    async () => {
      const wurzel = bereich();
      const kopf = path.join(wurzel, 'Mengen.md');
      const text = tabellenText(
        ['  fields:', '    - name: menge', '      type: number', `  lastId: ${VIELE}`],
        datensatzZeilen(VIELE, () => ['viele']),
      );
      const ergebnis = await pruefeKonsistenz({
        fsp: speicher(new Map([[kopf, text]])),
        wurzel,
        sicht: sicht([kopf]),
        tabelle: 'Mengen',
      });
      expect(ergebnis.status).toBe('ready');
      const befunde = nurCode(ergebnis, KONSISTENZ_BEFUNDE.typVerletzt);
      expect(befunde).toHaveLength(VIELE);
      expect(ergebnis.befunde).toHaveLength(VIELE);
      expect(befunde[0]).toMatchObject({ id: ERSTE, feld: 'menge', wert: 'viele' });
      expect(befunde[VIELE - 1]).toMatchObject({ id: LETZTE, feld: 'menge', wert: 'viele' });
    },
    RECHEN_ZEITLIMIT,
  );

  it(
    'meldet das unbekannte Feld einer Abfrage in 200 000 Dokumenten, je Dokument einmal',
    async () => {
      const wurzel = bereich();
      const kopf = path.join(wurzel, 'Library.md');
      const texte = new Map([
        [kopf, tabellenText(['  fields:', '    - name: title', '  lastId: 0'], [])],
      ]);
      // In einem eigenen Ordner, damit die Dokumente keine Kandidaten für
      // zurückgebliebene Karteikarten der Tabelle sind.
      const dokumente = [];
      for (let n = 1; n <= VIELE; n++) {
        const pfad = path.join(wurzel, 'Notizen', dokumentName(n));
        texte.set(
          pfad,
          ['```perspective-query', 'LIST RECORDS FROM "Library" WHERE seiten > 3', '```', ''].join(
            '\n',
          ),
        );
        dokumente.push(pfad);
      }
      const ergebnis = await pruefeKonsistenz({
        fsp: speicher(texte),
        wurzel,
        sicht: sicht([kopf], dokumente),
      });
      expect(ergebnis.status).toBe('ready');
      const befunde = nurCode(ergebnis, KONSISTENZ_BEFUNDE.abfrageFeldUnbekannt);
      expect(befunde).toHaveLength(VIELE);
      expect(ergebnis.befunde).toHaveLength(VIELE);
      expect(befunde[0]).toMatchObject({ datei: dokumente[0], zeile: 2, feld: 'seiten' });
      expect(befunde[VIELE - 1]).toMatchObject({
        datei: dokumente[VIELE - 1],
        zeile: 2,
        feld: 'seiten',
      });
    },
    RECHEN_ZEITLIMIT,
  );
});

// --- Datensätze einer neuen Tabelle aus einem Paket --------------------------------------------

// Am 2026-12-16 beim Nachzug in den Zug gefunden: Die Weitergabe als Paket ist
// nach der Suche vom 2026-11-25 entstanden und trug dieselbe Form erneut.
describe('Paket aktualisieren: sehr viele Datensätze einer neuen Tabelle (4T-002854)', () => {
  it(
    'liefert 200 000 Datensätze einer neuen Tabelle als Anweisungen',
    async () => {
      const wurzel = bereich();
      const text = tabellenText(
        ['  fields:', '    - name: titel', `  lastId: ${VIELE}`],
        datensatzZeilen(VIELE, (n) => [`T-${n}`]),
      );
      const ergebnis = await datensaetzeDerLieferung(
        {
          beschreibung: { changeRecords: 'none' },
          tabellen: { Gross: { storage: 'table', dateien: [{ pfad: 'Gross.md', text }] } },
        },
        [{ name: 'Gross', pfad: 'Gross.md' }],
        wurzel,
      );
      expect(ergebnis.ok, JSON.stringify(ergebnis).slice(0, 500)).toBe(true);
      expect(ergebnis.anweisungen).toHaveLength(VIELE);
      expect(ergebnis.anweisungen[0]).toMatchObject({ id: ERSTE, werte: { titel: 'T-1' } });
      expect(ergebnis.anweisungen[VIELE - 1]).toMatchObject({
        id: LETZTE,
        werte: { titel: `T-${VIELE}` },
      });
    },
    RECHEN_ZEITLIMIT,
  );
});
