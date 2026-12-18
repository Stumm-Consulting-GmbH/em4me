// 4T-002769 (Epic 3E-000269, Entwurf A7, S3): Prüffälle der Prüfung vor dem
// Schreiben am echten Code, über einen zusammengestellten Inhalt aus einem
// Bereich mit beiden Ablage-Formen.
//
// Tragend ist, dass die Prüfung den Inhalt sieht und nicht die Platte: Ein Fall
// ändert die Dateien nach dem Zusammenstellen, einer legt eine Karteikarte
// daneben, einer zählt jedes Lesen einer Datei im Bereich.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
  MAX_BEFUNDE_JE_TABELLE,
  FEHLER_CODES,
  pruefeGrenzen,
  pruefePaketInhalt,
} from '../../src/main/database/paket-pruefung.js';
import { stellePaketZusammen } from '../../src/main/database/paket-zusammenstellen.js';
import { KONSISTENZ_BEFUNDE } from '../../src/main/database/konsistenz-pruefung.js';
import {
  raeumeAuf,
  bereich,
  lege,
  bibliothek,
  sichtVon,
  datensatz,
  NUR_LESEN,
  LIBRARY_KOPF,
} from './paket-bereich-helfer.js';

afterEach(() => {
  vi.restoreAllMocks();
  raeumeAuf();
});

const ALLE = ['Library.md', 'Loans.md', 'Personen/Personen.md'];

async function inhalt(wurzel, tabellenMitDaten = ALLE, weitere = []) {
  const sicht = await sichtVon(wurzel);
  const ergebnis = await stellePaketZusammen({
    fsp: NUR_LESEN,
    wurzel,
    sicht,
    tabellenMitDaten,
    weitere,
  });
  expect(ergebnis.ok).toBe(true);
  return ergebnis.dateien;
}

const tabelle = (ergebnis, name) => ergebnis.tabellen.find((t) => t.name === name);
const codes = (befunde) => befunde.map((b) => b.code);

// Ein Segment der Library mit eigenen Datensätzen statt Neuromancer.
function segmentMit(...zeilen) {
  return ['---', 'doc-part: v1|2|Library', '---', ...zeilen, '', '```', ''].join('\n');
}

describe('Prüfung vor dem Schreiben: der saubere Inhalt (4T-002769, A7)', () => {
  it('meldet für die Bibliothek mit allen Daten keinen regelwidrigen Datensatz', async () => {
    const { wurzel } = bibliothek();
    const ergebnis = await pruefePaketInhalt({
      wurzel,
      dateien: await inhalt(wurzel),
      tabellenMitDaten: ALLE,
    });
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.befundeGesamt).toBe(0);
    expect(ergebnis.regelwidrig).toBe(0);
    expect(ergebnis.tabellen.map((t) => [t.name, t.pfad, t.mitDaten, t.datensaetze])).toEqual([
      ['Library', 'Library.md', true, 3],
      ['Loans', 'Loans.md', true, 1],
      ['Personen', 'Personen/Personen.md', true, 2],
    ]);
    expect(ergebnis.uebrige).toEqual({ befundeGesamt: 0, befunde: [] });
  });
});

describe('Prüfung vor dem Schreiben: Befunde je Tabelle (4T-002769, A7)', () => {
  it('zählt regelwidrige Datensätze je Tabelle und nennt die Befunde mit Grund', async () => {
    const { wurzel, pfade } = bibliothek();
    fs.writeFileSync(
      pfade.segment,
      segmentMit(...datensatz('r-00003', '', '271'), ...datensatz('r-00004', 'Ubik', 'viel')),
    );
    const ergebnis = await pruefePaketInhalt({
      wurzel,
      dateien: await inhalt(wurzel),
      tabellenMitDaten: ALLE,
    });
    expect(ergebnis.ok).toBe(true);
    const library = tabelle(ergebnis, 'Library');
    expect(library.regelwidrig).toBe(2);
    expect(codes(library.befunde)).toEqual(
      expect.arrayContaining([KONSISTENZ_BEFUNDE.pflichtFehlt, KONSISTENZ_BEFUNDE.typVerletzt]),
    );
    // Die Pfade der Befunde sind relativ zur Bereichs-Wurzel.
    expect(library.befunde.every((b) => b.pfad === 'Library.md')).toBe(true);
    expect(library.befunde.map((b) => b.datei)).toContain('Library•part-00002.md');
    expect(tabelle(ergebnis, 'Loans').regelwidrig).toBe(0);
    expect(ergebnis.regelwidrig).toBe(2);
  });

  it('meldet den Verweis auf eine Tabelle ohne mitreisende Daten als fehlendes Ziel', async () => {
    const { wurzel } = bibliothek();
    const ergebnis = await pruefePaketInhalt({
      wurzel,
      dateien: await inhalt(wurzel, ['Loans.md']),
      tabellenMitDaten: ['Loans.md'],
    });
    expect(ergebnis.ok).toBe(true);
    const loans = tabelle(ergebnis, 'Loans');
    expect(loans.mitDaten).toBe(true);
    expect(codes(loans.befunde)).toEqual([
      KONSISTENZ_BEFUNDE.verweisZielFehlt,
      KONSISTENZ_BEFUNDE.verweisZielFehlt,
    ]);
    expect(loans.regelwidrig).toBe(1);
    expect(tabelle(ergebnis, 'Library')).toMatchObject({ mitDaten: false, datensaetze: 0 });
    expect(tabelle(ergebnis, 'Personen')).toMatchObject({ mitDaten: false, datensaetze: 0 });
  });

  it('gibt höchstens die Obergrenze an Befunden je Tabelle und zählt alle', async () => {
    const { wurzel, pfade } = bibliothek();
    const zahl = MAX_BEFUNDE_JE_TABELLE + 3;
    const zeilen = [];
    for (let i = 0; i < zahl; i += 1)
      zeilen.push(...datensatz(`r-${String(i + 3).padStart(5, '0')}`, `Buch ${i}`, 'viel'));
    fs.writeFileSync(pfade.segment, segmentMit(...zeilen));
    fs.writeFileSync(pfade.library, LIBRARY_KOPF.replace('lastId: 3', `lastId: ${zahl + 2}`));
    const ergebnis = await pruefePaketInhalt({ wurzel, dateien: await inhalt(wurzel) });
    const library = tabelle(ergebnis, 'Library');
    expect(library.befunde).toHaveLength(MAX_BEFUNDE_JE_TABELLE);
    expect(library.befundeGesamt).toBe(zahl);
    expect(library.regelwidrig).toBe(zahl);
  });
});

describe('Prüfung vor dem Schreiben: der Inhalt, nicht die Platte (4T-002769, A7)', () => {
  it('prüft den Stand des Zusammenstellens, auch wenn die Platte sich danach ändert', async () => {
    const { wurzel, pfade } = bibliothek();
    const dateien = await inhalt(wurzel);
    fs.writeFileSync(pfade.segment, segmentMit(...datensatz('r-00003', '', 'viel')));
    fs.writeFileSync(pfade.ada, '---\ndb-record: r-00002\nname: Ada\n---\n');
    const ergebnis = await pruefePaketInhalt({ wurzel, dateien, tabellenMitDaten: ALLE });
    expect(ergebnis.befundeGesamt).toBe(0);
  });

  it('liest keine Datei des Bereichs von der Platte', async () => {
    const { wurzel } = bibliothek();
    const dateien = await inhalt(wurzel);
    const imBereich = (p) => typeof p === 'string' && path.resolve(p).startsWith(wurzel);
    const gelesen = [];
    const merke = (original) =>
      function (p, ...rest) {
        if (imBereich(p)) gelesen.push(p);
        return original.call(this, p, ...rest);
      };
    const original = {
      readFile: fs.promises.readFile,
      readFileSync: fs.readFileSync,
      stat: fs.promises.stat,
    };
    vi.spyOn(fs.promises, 'readFile').mockImplementation(merke(original.readFile));
    vi.spyOn(fs, 'readFileSync').mockImplementation(merke(original.readFileSync));
    vi.spyOn(fs.promises, 'stat').mockImplementation(merke(original.stat));
    const ergebnis = await pruefePaketInhalt({ wurzel, dateien, tabellenMitDaten: ALLE });
    expect(ergebnis.ok).toBe(true);
    expect(gelesen).toEqual([]);
    // Gegenprobe: Das Zusammenstellen liest von der Platte, und die Zählung sieht es.
    await inhalt(wurzel);
    vi.restoreAllMocks();
    expect(gelesen.length).toBeGreaterThan(0);
  });

  it('sieht eine Karteikarte nicht, die auf der Platte liegt und nicht im Paket steht', async () => {
    const { wurzel } = bibliothek();
    const dateien = await inhalt(wurzel);
    // Mit derselben Kennung wie Ada: Gesehen, wäre sie eine doppelte Kennung.
    lege(wurzel, 'Personen/Grace.md', '---\ndb-record: r-00001\nname: Grace\n---\n');
    const ergebnis = await pruefePaketInhalt({ wurzel, dateien, tabellenMitDaten: ALLE });
    expect(tabelle(ergebnis, 'Personen')).toMatchObject({ datensaetze: 2, befundeGesamt: 0 });
    expect(ergebnis.befundeGesamt).toBe(0);
    // Gegenprobe: In einem neuen Zusammenstellen wäre sie eine doppelte Kennung.
    const neu = await pruefePaketInhalt({ wurzel, dateien: await inhalt(wurzel) });
    expect(codes(tabelle(neu, 'Personen').befunde)).toContain(KONSISTENZ_BEFUNDE.kennungDoppelt);
  });

  it('prüft den Inhalt in einem leeren Bereich vollständig, Segmente und Karteikarten eingeschlossen (4T-002771, E3)', async () => {
    // Das Einlesen prüft ein Paket gegen einen Bereich, in dem nichts davon
    // liegt. Die Verzeichnisse kommen damit allein aus dem Inhalt.
    const { wurzel, pfade } = bibliothek();
    fs.writeFileSync(pfade.segment, segmentMit(...datensatz('r-00003', '', 'viel')));
    const dateien = await inhalt(wurzel);
    const leer = bereich();
    const ergebnis = await pruefePaketInhalt({ wurzel: leer, dateien, tabellenMitDaten: ALLE });
    expect(ergebnis.ok).toBe(true);
    expect(tabelle(ergebnis, 'Library')).toMatchObject({ datensaetze: 3, regelwidrig: 1 });
    expect(tabelle(ergebnis, 'Personen')).toMatchObject({ datensaetze: 2, befundeGesamt: 0 });
    expect(fs.readdirSync(leer)).toEqual([]);
  });

  it('liest kein Verzeichnis des Bereichs von der Platte (4T-002771, E3)', async () => {
    const { wurzel } = bibliothek();
    const dateien = await inhalt(wurzel);
    const gelesen = [];
    const original = fs.promises.readdir;
    vi.spyOn(fs.promises, 'readdir').mockImplementation(function (p, ...rest) {
      if (typeof p === 'string' && path.resolve(p).startsWith(wurzel)) gelesen.push(p);
      return original.call(this, p, ...rest);
    });
    const ergebnis = await pruefePaketInhalt({ wurzel, dateien, tabellenMitDaten: ALLE });
    expect(ergebnis.ok).toBe(true);
    expect(tabelle(ergebnis, 'Personen').datensaetze).toBe(2);
    expect(gelesen).toEqual([]);
    // Gegenprobe: Das Zusammenstellen liest Verzeichnisse, und die Zählung sieht es.
    await inhalt(wurzel);
    vi.restoreAllMocks();
    expect(gelesen.length).toBeGreaterThan(0);
  });
});

describe('Prüfung vor dem Schreiben: Grenzen des Pakets (4T-002769, A7)', () => {
  it('weist einen Inhalt hart ab, der eine Grenze des Archiv-Bausteins verletzt', async () => {
    const { wurzel } = bibliothek();
    const dateien = await inhalt(wurzel);
    for (const fremd of [
      { pfad: 'CON.md', text: '# x\n' },
      { pfad: 'a:b.md', text: '# x\n' },
      { pfad: 'Library.md', text: '# doppelt\n' },
    ]) {
      const ergebnis = await pruefePaketInhalt({ wurzel, dateien: [...dateien, fremd] });
      expect(ergebnis).toMatchObject({ ok: false, code: 'grenzen' });
      expect(typeof ergebnis.grund).toBe('string');
    }
    expect(pruefeGrenzen(dateien)).toBe(null);
  });

  it('prüft gegen die feste Liste der Endungen, nicht gegen die der Dateien (Etappe 3)', async () => {
    const { wurzel } = bibliothek();
    const dateien = await inhalt(wurzel);
    // Eine Endung, die keine Datei des Inhalts sonst trägt und die die feste
    // Liste nicht kennt: Aus den Dateien abgeleitet wäre sie zugelassen.
    const fremd = { pfad: 'Notizen/Plan.txt', text: 'Plan\n' };
    expect(await pruefePaketInhalt({ wurzel, dateien: [...dateien, fremd] })).toMatchObject({
      ok: false,
      code: 'grenzen',
      grund: 'paketEndung',
      einzelheit: 'Notizen/Plan.txt',
    });
    // Ein Änderungsbeleg nur, wenn die Belege mitreisen.
    const beleg = { pfad: 'Library.mddl', text: '{}\n' };
    expect(pruefeGrenzen([...dateien, beleg])).toMatchObject({ grund: 'paketEndung' });
    expect(pruefeGrenzen([...dateien, beleg], { belegeReisenMit: true })).toBe(null);
    expect(await pruefePaketInhalt({ wurzel, dateien, belegeReisenMit: 'ja' })).toMatchObject({
      ok: false,
      code: 'eingabe',
    });
  });

  it('weist einen Inhalt in falscher Form ab und hält den Katalog geschlossen', async () => {
    const { wurzel } = bibliothek();
    for (const p of [
      { wurzel: '', dateien: [] },
      { wurzel, dateien: 'x' },
      { wurzel, dateien: [{ pfad: 'a.md' }] },
      { wurzel, dateien: [{ pfad: 'a.md', text: 'x', bytes: new Uint8Array(1) }] },
      { wurzel, dateien: [], tabellenMitDaten: 'x' },
    ])
      expect(await pruefePaketInhalt(p)).toMatchObject({ ok: false, code: 'eingabe' });
    expect(FEHLER_CODES).toEqual(['eingabe', 'grenzen']);
  });
});
