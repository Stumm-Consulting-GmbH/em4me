// 4T-002891 (Epic 3E-000454, AK3): Dasselbe Dokument ist in zwei Fenstern
// offen, eines speichert. Die Datei-Beobachtung unterdrückt den eigenen Stand
// nur für das speichernde Fenster; das andere bekommt 'file:changed' mit dem
// Grund «anderes Fenster» (Entscheidung des Auftraggebers «102 A»). Ein eigener
// Stand ohne Fenster (Workflow, Bereichs-Einrichtung) bleibt für alle Fenster
// unterdrückt, eine fremde Änderung erreicht alle Fenster ohne Grund.
//
// Geprüft wird an der echten Beobachtung (chokidar) und am echten Merker; die
// Fenster sind Attrappen, die ihre Meldungen sammeln.
//
// 4T-003190 (AK1 bis AK6): Scheitert die Meldung an eines von drei Fenstern,
// erfahren die übrigen die Änderung trotzdem genau einmal, und nachgeholt wird
// allein für das gescheiterte.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BEOBACHTUNG_ZEITLIMIT } from '../zeitlimits.js';

// 4T-003190: Die Fälle mit drei Fenstern warten mehrere Ruhezeiten der echten
// Beobachtung ab; unter Last reicht die Vorgabe von fünf Sekunden nicht.
vi.setConfig({ testTimeout: BEOBACHTUNG_ZEITLIMIT });

const require = createRequire(import.meta.url);
const netzPfade = require('../../src/main/documents/network-paths.js');
const selbstSchreib = require('../../src/main/documents/self-write.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');

let dir;
let beobachtung;

function fenster() {
  const meldungen = [];
  return {
    meldungen,
    isDestroyed: () => false,
    webContents: { send: (...args) => meldungen.push(args) },
  };
}

async function warteBis(bedingung, frist = 8000) {
  const ende = Date.now() + frist;
  while (Date.now() < ende) {
    if (bedingung()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return bedingung();
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  selbstSchreib._leeren();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beobachtung-fenster-'));
});

afterEach(async () => {
  if (beobachtung) await beobachtung.unwatchAll();
  beobachtung = null;
  selbstSchreib._leeren();
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Windows-Handle: Temp-Rest ist unkritisch */
  }
});

// Zwei Fenster (Kennung 1 und 2) beobachten dieselbe Datei.
async function zweiFenster() {
  const datei = path.join(dir, 'Notiz.md');
  fs.writeFileSync(datei, '# Notiz\n', 'utf8');
  const f1 = fenster();
  const f2 = fenster();
  const fensterListe = new Map([
    [1, f1],
    [2, f2],
  ]);
  beobachtung = createFileWatching({ windows: () => fensterListe });
  beobachtung.watchFile(datei, 1);
  beobachtung.watchFile(datei, 2);
  // Die Beobachtung braucht einen Augenblick, bis sie Ereignisse liefert.
  await pause(400);
  return { datei, f1, f2 };
}

describe('Datei-Beobachtung: Speichern in einem von zwei Fenstern (4T-002891)', () => {
  it('meldet dem anderen Fenster das Speichern mit Grund, dem speichernden nicht', async () => {
    const { datei, f1, f2 } = await zweiFenster();
    selbstSchreib.merke(datei, '# Notiz\n\nGespeichert in Fenster 1\n', 1);
    fs.writeFileSync(datei, '# Notiz\n\nGespeichert in Fenster 1\n', 'utf8');

    expect(await warteBis(() => f2.meldungen.length > 0)).toBe(true);
    expect(f2.meldungen).toEqual([['file:changed', datei, { grund: 'anderesFenster' }]]);
    expect(f1.meldungen).toEqual([]);
  });

  it('unterdrückt einen eigenen Stand ohne Fenster für alle, eine fremde Änderung erreicht beide ohne Grund', async () => {
    const { datei, f1, f2 } = await zweiFenster();
    // Eigener Schreibweg ohne Fenster (etwa ein Workflow-Schritt).
    selbstSchreib.merke(datei, '# Notiz\n\nVom Programm\n');
    fs.writeFileSync(datei, '# Notiz\n\nVom Programm\n', 'utf8');
    // Die Meldung des eigenen Stands muss vor der fremden Änderung durch sein.
    await pause(900);
    expect(f1.meldungen).toEqual([]);
    expect(f2.meldungen).toEqual([]);

    // Fremde Änderung: beide Fenster, ohne Grund.
    fs.writeFileSync(datei, '# Notiz\n\nVon außen\n', 'utf8');
    expect(await warteBis(() => f1.meldungen.length > 0 && f2.meldungen.length > 0)).toBe(true);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
  });
});

// Drei Fenster (Kennung 1 bis 3) an derselben Datei; die Meldung an Fenster 2
// scheitert, solange `ausfall.aktiv` gilt. Ein Schalter statt eines Fehlers nur
// beim ersten Aufruf, weil das rohe Ereignis derselben Änderung rund 400 ms
// später eine zweite Prüfung anstößt: Sie holte die Meldung bereits nach, bevor
// der Prüffall den Zustand dazwischen ansehen kann.
const ALTER_INHALT = '# Notiz\n';
async function dreiFenster() {
  const datei = path.join(dir, 'Notiz.md');
  fs.writeFileSync(datei, ALTER_INHALT, 'utf8');
  const ausfall = { aktiv: true, versuche: 0 };
  const f1 = fenster();
  const f2 = fenster();
  const f3 = fenster();
  const sende = f2.webContents.send;
  f2.webContents.send = (...args) => {
    if (ausfall.aktiv) {
      ausfall.versuche += 1;
      throw new Error('Fenster 2 nicht erreichbar');
    }
    sende(...args);
  };
  const fensterListe = new Map([
    [1, f1],
    [2, f2],
    [3, f3],
  ]);
  beobachtung = createFileWatching({ windows: () => fensterListe });
  for (const id of fensterListe.keys()) beobachtung.watchFile(datei, id);
  await pause(400);
  return { datei, ausfall, f1, f2, f3 };
}

// Gleicher Inhalt, neue Änderungszeit: löst eine Prüfung ohne neuen Inhalt aus.
function beruehre(datei) {
  const spaeter = new Date(Date.now() + 5000);
  fs.utimesSync(datei, spaeter, spaeter);
}

// Länger als der Nachlauf des rohen Ereignisses samt Prüfung.
const RUHE_MS = 1000;

describe('Datei-Beobachtung: Die Meldung an eines von drei Fenstern scheitert (4T-003190)', () => {
  let warnungen;

  beforeEach(() => {
    warnungen = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const warnungenZu = (datei) => warnungen.mock.calls.filter((z) => z.includes(datei));

  // Ändert die Datei von außen und wartet, bis der Fehlschlag an Fenster 2
  // eingetreten und der Nachlauf vorbei ist.
  async function aendereMitAusfall(datei, ausfall, inhalt) {
    fs.writeFileSync(datei, inhalt, 'utf8');
    expect(await warteBis(() => ausfall.versuche > 0)).toBe(true);
    await pause(RUHE_MS);
  }

  it('Fall 1: die übrigen Fenster erfahren die Änderung genau einmal, der Fehlschlag steht im Protokoll', async () => {
    const { datei, ausfall, f1, f2, f3 } = await dreiFenster();
    await aendereMitAusfall(datei, ausfall, '# Notiz\n\nVon außen\n');

    expect(f1.meldungen).toEqual([['file:changed', datei]]);
    expect(f3.meldungen).toEqual([['file:changed', datei]]);
    expect(f2.meldungen).toEqual([]);
    expect(warnungenZu(datei).length).toBeGreaterThan(0);
  });

  it('Fall 2: beim nächsten Ereignis mit gleichem Inhalt wird nur das gescheiterte Fenster benachrichtigt', async () => {
    const { datei, ausfall, f1, f2, f3 } = await dreiFenster();
    await aendereMitAusfall(datei, ausfall, '# Notiz\n\nVon außen\n');

    ausfall.aktiv = false;
    beruehre(datei);
    expect(await warteBis(() => f2.meldungen.length > 0)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
    expect(f3.meldungen).toEqual([['file:changed', datei]]);
  });

  it('Fall 3: ein neuer Inhalt erreicht alle Fenster einmal, das gescheiterte nicht zusätzlich für den alten', async () => {
    const { datei, ausfall, f1, f2, f3 } = await dreiFenster();
    await aendereMitAusfall(datei, ausfall, '# Notiz\n\nErster Stand\n');

    ausfall.aktiv = false;
    fs.writeFileSync(datei, '# Notiz\n\nZweiter Stand von außen\n', 'utf8');
    expect(await warteBis(() => f2.meldungen.length > 0)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
    for (const f of [f1, f3]) {
      expect(f.meldungen).toEqual([
        ['file:changed', datei],
        ['file:changed', datei],
      ]);
    }
  });

  it('Fall 4: das Nachholen trägt denselben Grund, das speichernde Fenster erfährt nichts', async () => {
    const { datei, ausfall, f1, f2, f3 } = await dreiFenster();
    const inhalt = '# Notiz\n\nGespeichert in Fenster 1\n';
    selbstSchreib.merke(datei, inhalt, 1);
    await aendereMitAusfall(datei, ausfall, inhalt);
    const mitGrund = [['file:changed', datei, { grund: 'anderesFenster' }]];
    expect(f3.meldungen).toEqual(mitGrund);

    ausfall.aktiv = false;
    beruehre(datei);
    expect(await warteBis(() => f2.meldungen.length > 0)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual(mitGrund);
    expect(f3.meldungen).toEqual(mitGrund);
    expect(f1.meldungen).toEqual([]);
  });

  // Das erneute Öffnen im selben Fenster liest die Datei frisch; auch dann darf
  // die alte Meldung nicht mehr nachkommen.
  describe.each([
    ['unwatchFile', (datei) => beobachtung.unwatchFile(datei, 2)],
    ['unwatchAllForOwner', () => beobachtung.unwatchAllForOwner(2)],
  ])('Fall 5: Fenster 2 gibt die Datei vorher frei (%s)', (_name, gibFrei) => {
    it.each([
      ['und beobachtet sie nicht mehr', false],
      ['und öffnet sie danach erneut', true],
    ])('%s: nichts wird nachgeholt', async (_fall, erneut) => {
      const { datei, ausfall, f1, f2, f3 } = await dreiFenster();
      await aendereMitAusfall(datei, ausfall, '# Notiz\n\nVon außen\n');

      await gibFrei(datei);
      if (erneut) beobachtung.watchFile(datei, 2);
      ausfall.aktiv = false;
      beruehre(datei);
      await pause(RUHE_MS + 200);
      expect(f2.meldungen).toEqual([]);
      expect(f1.meldungen).toEqual([['file:changed', datei]]);
      expect(f3.meldungen).toEqual([['file:changed', datei]]);
    });
  });

  it('Fall 6: das Verschwinden der Datei erreicht die übrigen Fenster', async () => {
    const { datei, f1, f2, f3 } = await dreiFenster();
    fs.rmSync(datei);
    expect(await warteBis(() => f1.meldungen.length > 0)).toBe(true);
    await pause(100);
    expect(f1.meldungen).toEqual([['file:removed', datei]]);
    expect(f3.meldungen).toEqual([['file:removed', datei]]);
    expect(f2.meldungen).toEqual([]);
    expect(warnungenZu(datei).length).toBe(1);
  });

  it('Fall 7: die Meldung eines geänderten Folgeteils erreicht die übrigen Fenster und zählt nur sie', async () => {
    const { datei, f1, f2, f3 } = await dreiFenster();
    expect(beobachtung.meldeDateiAenderung(datei)).toBe(2);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
    expect(f3.meldungen).toEqual([['file:changed', datei]]);
    expect(f2.meldungen).toEqual([]);
    expect(warnungenZu(datei).length).toBe(1);
  });

  it('die Umstellung auf den Abfrage-Betrieb nimmt das ausstehende Fenster mit', async () => {
    const { datei, ausfall, f1, f2, f3 } = await dreiFenster();
    await aendereMitAusfall(datei, ausfall, '# Notiz\n\nVon außen\n');

    // Der Pfad gilt ab jetzt als Netz-Pfad; die nächste Anmeldung stellt um.
    vi.spyOn(netzPfade, 'istNetzPfad').mockReturnValue(true);
    const neueBeobachtung = vi.spyOn(netzPfade, 'watchOptionenFuer');
    beobachtung.watchFile(datei, 1);
    await pause(400);
    // Die Umstellung hat stattgefunden: Ein neuer Beobachter wurde angelegt.
    expect(neueBeobachtung).toHaveBeenCalledWith(datei);
    ausfall.aktiv = false;
    beruehre(datei);
    expect(await warteBis(() => f2.meldungen.length > 0)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
    expect(f3.meldungen).toEqual([['file:changed', datei]]);
  });
});

describe('Merker eigener Schreibvorgänge: speicherndes Fenster (4T-002891)', () => {
  it('nennt das speichernde Fenster, null ohne Fenster, nichts bei fremdem Stand', async () => {
    const datei = path.join(dir, 'a.md');
    fs.writeFileSync(datei, 'eins\n', 'utf8');
    expect(await selbstSchreib.eigenerStand(datei)).toBe(null);

    selbstSchreib.merke(datei, 'eins\n', 7);
    expect(await selbstSchreib.eigenerStand(datei)).toEqual({ fenster: 7 });
    expect(await selbstSchreib.istEigenerStand(datei)).toBe(true);

    // Derselbe Inhalt erneut ohne Fenster geschrieben: Der jüngere Schreibweg gilt.
    selbstSchreib.merke(datei, 'eins\n');
    expect(await selbstSchreib.eigenerStand(datei)).toEqual({ fenster: null });

    // Fremder Inhalt auf der Platte.
    fs.writeFileSync(datei, 'fremd\n', 'utf8');
    expect(await selbstSchreib.eigenerStand(datei)).toBe(null);
    expect(await selbstSchreib.istEigenerStand(datei)).toBe(false);
  });

  it('vergisst das Fenster mit dem Verfall des Stands', async () => {
    const datei = path.join(dir, 'b.md');
    selbstSchreib.merke(datei, 'alt\n', 3);
    selbstSchreib.merke(datei, 'neu\n', 4);
    selbstSchreib.abgeschlossen(datei, 'neu\n');
    // Der ältere Stand ist verfallen; trägt die Platte ihn, gilt er als fremd.
    fs.writeFileSync(datei, 'alt\n', 'utf8');
    expect(await selbstSchreib.eigenerStand(datei)).toBe(null);
    fs.writeFileSync(datei, 'neu\n', 'utf8');
    expect(await selbstSchreib.eigenerStand(datei)).toEqual({ fenster: 4 });
    selbstSchreib.vergiss(datei);
    expect(await selbstSchreib.eigenerStand(datei)).toBe(null);
  });
});
