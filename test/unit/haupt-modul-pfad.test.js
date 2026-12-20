// 4T-003220 (Epic 3E-000432): Prüffälle zu `hauptModulPfad` und Wächter über
// seinen Gebrauch.
//
// Ein Ablauf-Fall, der ein Modul des Hauptprozesses über seinen Pfad im
// Repositorium lädt, trifft nur am Quellstand die laufende Instanz. Gegen eine
// gebaute Programmdatei bekommt er eine zweite, leere Kopie; drei Fälle waren
// deshalb am 2026-12-16 dort rot, ohne dass die Anwendung einen Fehler hatte.
//
// Die Nachbildung wertet den Rumpf in diesem Prozess aus, gegen ein Modul in
// einem eigenen Ordner, das sie selbst geladen hat oder eben nicht. Der Nachweis
// an der laufenden Anwendung sind die vier Ablauf-Fälle selbst.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const E2E = path.join(ROOT, 'test', 'e2e');
const { hauptModulPfad } = require('../e2e/helpers/haupt-zugriff.js');

const MODUL = 'src/main/index/store.js';
let wurzel;

function appUnter(appPfad) {
  return { evaluate: async (fn, arg) => fn({ app: { getAppPath: () => appPfad } }, arg) };
}

function legeModulAn(ordner) {
  const datei = path.join(ordner, ...MODUL.split('/'));
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  fs.writeFileSync(datei, 'module.exports = { indexes: new Map() };\n');
  return datei;
}

beforeEach(() => {
  wurzel = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-hauptmodul-')));
});
afterEach(() => fs.rmSync(wurzel, { recursive: true, force: true }));

describe('hauptModulPfad: das laufende Modul statt einer Kopie', () => {
  it('liefert unter dem Pfad der Anwendung genau die geladene Instanz', async () => {
    const laufend = path.join(wurzel, 'app.asar');
    const datei = legeModulAn(laufend);
    legeModulAn(path.join(wurzel, 'repositorium'));
    const instanz = createRequire(datei)(datei);
    instanz.indexes.set('bereich', 1);
    const pfad = await hauptModulPfad(appUnter(laufend), MODUL);
    expect(pfad).toBe(datei);
    expect(createRequire(pfad)(pfad).indexes.get('bereich')).toBe(1);
  });

  it('scheitert mit dem Namen des Moduls, wenn es nicht geladen ist, und lädt nichts', async () => {
    const datei = legeModulAn(wurzel);
    await expect(hauptModulPfad(appUnter(wurzel), MODUL)).rejects.toThrow(
      /src\/main\/index\/store\.js ist im Hauptprozess nicht geladen/,
    );
    expect(Object.keys(createRequire(datei).cache)).not.toContain(datei);
  });

  it.runIf(process.platform === 'win32')(
    'findet das Modul unter Windows auch bei anderer Schreibung des Laufwerks',
    async () => {
      const datei = legeModulAn(wurzel);
      createRequire(datei)(datei);
      const anders =
        (wurzel[0] === wurzel[0].toUpperCase()
          ? wurzel[0].toLowerCase()
          : wurzel[0].toUpperCase()) + wurzel.slice(1);
      expect(await hauptModulPfad(appUnter(anders), MODUL)).toBe(datei);
    },
  );
});

describe('Wächter: kein Ablauf-Fall lädt ein Modul am Helfer vorbei', () => {
  const dateien = fs
    .readdirSync(E2E, { recursive: true })
    .map(String)
    .filter((d) => d.endsWith('.spec.js'));
  const laden = dateien
    .map((d) => [d, fs.readFileSync(path.join(E2E, d), 'utf8')])
    .filter(([, text]) => /\.createRequire\(/.test(text));

  it('die Suche findet die bekannten Fälle', () => {
    expect(laden.length).toBeGreaterThanOrEqual(4);
  });

  // Je Lade-Stelle mindestens ein Aufruf des Helfers: Eine Datei, die ihn
  // einmal nutzt und ein zweites Modul daneben vorbei lädt, fällt hier auf.
  const zahl = (text, muster) => text.split(muster).length - 1;
  it('jede ladende Prüfdatei nimmt hauptModulPfad und keinen Pfad des Repositoriums', () => {
    const verstoesse = laden
      .filter(
        ([, text]) =>
          zahl(text, 'hauptModulPfad(app, ') < zahl(text, '.createRequire(') ||
          /'src',\s*'main'/.test(text),
      )
      .map(([d]) => d);
    expect(verstoesse).toEqual([]);
  });

  it('die genannten Module gibt es', () => {
    for (const [d, text] of laden) {
      const namen = [...text.matchAll(/'(src\/main\/[^']+\.js)'/g)].map((m) => m[1]);
      expect(namen.length, d).toBeGreaterThan(0);
      for (const name of namen) expect(fs.existsSync(path.join(ROOT, name)), name).toBe(true);
    }
  });
});

describe('Voraussetzung an der Programmdatei', () => {
  it('der Bau packt src/ unverändert und startet den Hauptprozess daraus', () => {
    const paket = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(paket.main).toBe('src/main/main.js');
    expect(paket.build.files).toContain('src/**/*');
  });
});
