// 4T-002891 (Epic 3E-000454, AK3): Dasselbe Dokument ist in zwei Fenstern
// offen, eines speichert. Die Datei-Beobachtung unterdrückt den eigenen Stand
// nur für das speichernde Fenster; das andere bekommt 'file:changed' mit dem
// Grund «anderes Fenster» (Entscheidung des Auftraggebers «102 A»). Ein eigener
// Stand ohne Fenster (Workflow, Bereichs-Einrichtung) bleibt für alle Fenster
// unterdrückt, eine fremde Änderung erreicht alle Fenster ohne Grund.
//
// Geprüft wird an der echten Beobachtung (chokidar) und am echten Merker; die
// Fenster sind Attrappen, die ihre Meldungen sammeln.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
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
