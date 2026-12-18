// 4T-002638 (Epic 3E-000268, Schritt 2; Story 4S-001209 AK1): Die Zählung vor dem
// Wechsel der Ablage-Form einer Tabelle.
//
// **Gegenstand** ist `zaehleAblageFormWechsel`: in beiden Richtungen die Zahl der
// Datensätze, die bis zum Einlesen nicht mehr als Bestand gelten, in der Richtung
// Kartei nach Tabelle je Verlust-Art die Zahl der Karteikarten, die Zahl der
// Karteikarten, deren Belege übertragen werden, und der Hinweis ohne Zahl, wo
// eine Art nicht zu ermitteln ist. Dazu die gemeinsame Meldung beider Wege.
//
// **Echtes Dateisystem in temporären Ordnern**; die Sicht des Index ist von Hand
// gebaut, in der Gestalt der Index-Einträge (Treffer je Datei, Namens-Karte).
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  RICHTUNGEN,
  VERLUST_ARTEN,
  zaehleAblageFormWechsel,
} from '../../src/main/database/storage-form-count.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { schreibeBeleg } from '../../src/main/database/change-log.js';
import { ablageFormMeldung } from '../../src/shared/database/storage-form-message.js';
import { isFilesystemCaseInsensitive } from '../../src/shared/platform.js';

const fsp = fs.promises;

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

function ordner() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ablage-zaehlung-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

function schreibe(wurzel, name, text) {
  const pfad = path.join(wurzel, name);
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

const KOPF_KARTEI = (key = '  key: Name\n') =>
  `---\ndb-table:\n  storage: cards\n${key}  fields:\n    - name: Name\n    - name: Ort\n  lastId: 3\n---\n`;

// Drei Karteikarten: «Ada» mit Freitext, Block-Anker und Verweis auf ein Bild;
// «Bob» trägt den Schlüssel «Robert» (Dateiname weicht ab); auf «Cleo» verweist
// eine Notiz.
function kartei(wurzel, key) {
  const tab = schreibe(wurzel, 'Autoren.md', KOPF_KARTEI(key));
  const ada = schreibe(
    wurzel,
    'Ada.md',
    '---\ndb-record: r-1\nName: Ada\nOrt: Bern\n---\n\nNotiz zu Ada ^merk\n\n![](bild.png)\n',
  );
  const bob = schreibe(wurzel, 'Bob.md', '---\ndb-record: r-2\nName: Robert\nOrt: Rom\n---\n');
  const cleo = schreibe(wurzel, 'Cleo.md', '---\ndb-record: r-3\nName: Cleo\nOrt: Oslo\n---\n\n');
  return { tab, ada, bob, cleo };
}

function sicht(wurzel, { ada, bob, cleo, tab }) {
  const notiz = path.join(wurzel, 'Notiz.md');
  return {
    files: new Map([
      [tab, []],
      [ada, [{ linkTyp: 'md', zielAbsolut: path.join(wurzel, 'bild.png') }]],
      [bob, []],
      [cleo, []],
      [notiz, [{ linkTyp: 'wiki', zielBasename: 'Cleo' }]],
    ]),
    nameMap: new Map([
      ['ada', new Set([ada])],
      ['bob', new Set([bob])],
      ['cleo', new Set([cleo])],
      ['notiz', new Set([notiz])],
    ]),
  };
}

describe('Zählung vor dem Wechsel der Ablage-Form (4T-002638, Schritt 2)', () => {
  it('Kartei nach Tabelle: Datensätze und je Verlust-Art die Zahl der Karteikarten', async () => {
    const wurzel = ordner();
    const dateien = kartei(wurzel);
    const bestand = await leseTabellenBestand(fsp, dateien.tab, 'Autoren.md');
    const ergebnis = await zaehleAblageFormWechsel({ bestand, sicht: sicht(wurzel, dateien), fsp });
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.zahlen).toEqual({
      richtung: RICHTUNGEN.zuTabelle,
      datensaetze: 3,
      verluste: {
        freitext: 1,
        textAnker: 1,
        eingehendeVerweise: 1,
        anhaenge: 1,
        dateinameWeichtAb: 1,
      },
      belegeKarteikarten: 0,
      belege: 0,
    });
    expect(Object.keys(ergebnis.zahlen.verluste)).toEqual([...VERLUST_ARTEN]);
    expect(ergebnis.signatur).toMatch(/^[0-9a-f]{64}$/);
  });

  // 4T-002688: Die Sicht führt die Karteikarten unter dem Pfad des Index; hier
  // weicht er in der Schreibweise des Dateinamens vom Pfad des Bestands ab.
  // Anhänge und eingehende Verweise schlagen über denselben Vergleichs-Schlüssel
  // nach. Aussage hat das nur auf einem Dateisystem ohne Unterscheidung der
  // Schreibweise: Dort treffen beide ihre Karteikarte (Muster `it.runIf` in
  // `datensatz-verweis-aufloesung.test.js`). Auf einem mit Unterscheidung sind
  // zwei Schreibweisen zwei Pfade; dort gilt die Gegen-Erwartung, und weder der
  // Anhang noch der Verweis zählt (Muster `it.skipIf` in `profil-lookup.test.js`).
  async function zaehleUnterAndererSchreibweise() {
    const wurzel = ordner();
    const dateien = kartei(wurzel);
    const gross = (p) => path.join(path.dirname(p), path.basename(p).toUpperCase());
    const anders = sicht(wurzel, {
      ...dateien,
      ada: gross(dateien.ada),
      cleo: gross(dateien.cleo),
    });
    const bestand = await leseTabellenBestand(fsp, dateien.tab, 'Autoren.md');
    return (await zaehleAblageFormWechsel({ bestand, sicht: anders, fsp })).zahlen.verluste;
  }

  it.runIf(isFilesystemCaseInsensitive())(
    'Anhänge und eingehende Verweise unter abweichender Schreibweise des Pfads (4T-002688)',
    async () => {
      const verluste = await zaehleUnterAndererSchreibweise();
      expect(verluste.anhaenge).toBe(1);
      expect(verluste.eingehendeVerweise).toBe(1);
    },
  );

  it.skipIf(isFilesystemCaseInsensitive())(
    'Gegen-Erwartung: zwei Schreibweisen sind zwei Pfade, nichts zählt (4T-002688)',
    async () => {
      const verluste = await zaehleUnterAndererSchreibweise();
      expect(verluste.anhaenge).toBe(0);
      expect(verluste.eingehendeVerweise).toBe(0);
    },
  );

  it('Kartei nach Tabelle: die Karteikarten mit Belegen werden als Übertrag gezählt', async () => {
    const wurzel = ordner();
    const dateien = kartei(wurzel);
    const naht = {
      jetzt: () => '2026-11-14T09:00:00Z',
      herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
    };
    const beleg = (id, ort, vorgang) => ({
      art: 'create',
      id,
      vorgang,
      felder: [{ name: 'Ort', neu: ort }],
    });
    await schreibeBeleg(dateien.ada, beleg('r-00001', 'Bern', '1'), naht);
    await schreibeBeleg(dateien.bob, beleg('r-00002', 'Rom', '2'), naht);
    const bestand = await leseTabellenBestand(fsp, dateien.tab, 'Autoren.md');
    const ergebnis = await zaehleAblageFormWechsel({ bestand, sicht: null, fsp });
    expect(ergebnis.zahlen.belegeKarteikarten).toBe(2);
    expect(ergebnis.zahlen.belege).toBe(2);
    expect(ergebnis.uebertrag.belege).toHaveLength(2);
  });

  it('ohne Sicht des Index und ohne einteiligen Schlüssel: Hinweis ohne Zahl', async () => {
    const wurzel = ordner();
    const dateien = kartei(wurzel, '');
    const bestand = await leseTabellenBestand(fsp, dateien.tab, 'Autoren.md');
    const ergebnis = await zaehleAblageFormWechsel({ bestand, sicht: null, fsp });
    expect(ergebnis.zahlen.verluste).toEqual({
      freitext: 1,
      textAnker: 1,
      eingehendeVerweise: null,
      anhaenge: null,
      dateinameWeichtAb: null,
    });
  });

  it('Tabelle nach Kartei: die Datensätze der Tabellen-Datei, keine Verlust-Arten', async () => {
    const wurzel = ordner();
    const tab = schreibe(
      wurzel,
      'Buecher.md',
      [
        '---',
        'db-table:',
        '  fields:',
        '    - name: Titel',
        '  lastId: 2',
        '---',
        '',
        '```perspective-records',
        '|- id="r-00001"',
        '| Faust',
        '|- id="r-00002"',
        '| Ulysses',
        '```',
        '',
      ].join('\n'),
    );
    const bestand = await leseTabellenBestand(fsp, tab, 'Buecher.md');
    const ergebnis = await zaehleAblageFormWechsel({ bestand, sicht: null, fsp });
    expect(ergebnis.zahlen).toEqual({
      richtung: RICHTUNGEN.zuKartei,
      datensaetze: 2,
      verluste: null,
      belegeKarteikarten: 0,
      belege: 0,
    });
    expect(ergebnis.uebertrag).toBe(null);
  });

  it('leere Tabelle in beiden Richtungen: keine Datensätze, keine Verluste', async () => {
    const wurzel = ordner();
    const kartei = schreibe(wurzel, 'Leer.md', KOPF_KARTEI());
    const leerKartei = await zaehleAblageFormWechsel({
      bestand: await leseTabellenBestand(fsp, kartei, 'Leer.md'),
      sicht: null,
      fsp,
    });
    expect(leerKartei.zahlen.datensaetze).toBe(0);
    expect(leerKartei.zahlen.verluste.freitext).toBe(0);
    expect(leerKartei.zahlen.belegeKarteikarten).toBe(0);
    const zweiter = ordner();
    const tabelle = schreibe(
      zweiter,
      'Leer.md',
      '---\ndb-table:\n  fields:\n    - name: Titel\n---\n',
    );
    const leerTabelle = await zaehleAblageFormWechsel({
      bestand: await leseTabellenBestand(fsp, tabelle, 'Leer.md'),
      sicht: null,
      fsp,
    });
    expect(leerTabelle.zahlen.datensaetze).toBe(0);
    expect(leerTabelle.zahlen.richtung).toBe(RICHTUNGEN.zuKartei);
  });

  it('dieselben Zahlen ergeben dieselbe Signatur, eine neue Karteikarte eine andere', async () => {
    const wurzel = ordner();
    const dateien = kartei(wurzel);
    const zaehle = async () =>
      zaehleAblageFormWechsel({
        bestand: await leseTabellenBestand(fsp, dateien.tab, 'Autoren.md'),
        sicht: null,
        fsp,
      });
    const erste = await zaehle();
    expect((await zaehle()).signatur).toBe(erste.signatur);
    schreibe(wurzel, 'Dora.md', '---\ndb-record: r-4\nName: Dora\n---\n');
    expect((await zaehle()).signatur).not.toBe(erste.signatur);
  });

  it('die Meldung nennt Richtung, Zahlen, Hinweise und die Schritte des Wegs', async () => {
    const t = (key) => key;
    const zahlen = {
      richtung: RICHTUNGEN.zuTabelle,
      datensaetze: 3,
      verluste: {
        freitext: 1,
        textAnker: 0,
        eingehendeVerweise: null,
        anhaenge: 2,
        dateinameWeichtAb: 0,
      },
      belegeKarteikarten: 1,
      belege: 2,
    };
    const handgriff = ablageFormMeldung(zahlen, t, { tabelle: 'Autoren' });
    expect(handgriff.nachricht).toBe('database.storageSwitch.direction.zuTabelle');
    expect(handgriff.zeilen).toContain('database.storageSwitch.records.other');
    expect(handgriff.zeilen).toContain('database.storageSwitch.lossUnknown');
    expect(handgriff.zeilen).toContain('database.storageSwitch.history');
    expect(handgriff.zeilen).toContain('database.storageSwitch.changeLog.zuTabelle.one');
    expect(handgriff.zeilen).toContain('database.storageSwitch.steps.remove.zuTabelle');
    const textWeg = ablageFormMeldung(zahlen, t, { tabelle: 'Autoren', textWeg: true });
    expect(textWeg.zeilen).toContain('database.storageSwitch.noTransfer');
    expect(textWeg.zeilen).not.toContain('database.storageSwitch.changeLog.zuTabelle.one');
    const zurueck = ablageFormMeldung(
      { ...zahlen, richtung: RICHTUNGEN.zuKartei, verluste: null },
      t,
      { tabelle: 'Autoren', textWeg: true },
    );
    expect(zurueck.zeilen).toContain('database.storageSwitch.changeLog.zuKartei');
    expect(zurueck.zeilen).not.toContain('database.storageSwitch.lossHeading');
  });
});
