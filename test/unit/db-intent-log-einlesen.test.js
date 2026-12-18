// 4T-002771 (Epic 3E-000269, Entwurf E1, E6): die beiden Ergänzungen der
// Klammer des Absichts-Protokolls für das Einlesen eines Pakets, an einer
// echten Klammer mit echter Sperr-Verwaltung in temporären Ordnern.
//
// Eine anzulegende Datei darf Bytes statt eines Textes tragen (ein Bild des
// Pakets), und ein Plan allein mit Dateien für den Papierkorb (der Rückweg des
// Einlesens) wird ausgeführt statt als «ändert nichts» übergangen. Eigene Datei
// neben `db-intent-log.test.js`, weil jene am Größen-Budget steht.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';

let tmpDirs = [];
let verwaltungen = [];

afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Letzter Ausweg: Temp-Rest bleibt im OS-Temp liegen; unkritisch.
    }
  }
  tmpDirs = [];
});

const ZEITPUNKT = '2026-11-22T08:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };
const KONFIG = { leseKonfig: async () => undefined };

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-absicht-einlesen-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

function lege(wurzel, name, text) {
  const pfad = path.join(wurzel, name);
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

function klammer(papierkorb) {
  const verwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(verwaltung);
  return erzeugeAbsichtsProtokoll({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    ...(papierkorb ? { papierkorb } : {}),
  });
}

// Ohne Sperren legt keine Sperre den Sperr-Ordner an; das Einlesen legt ihn
// mit seiner Marke an, bevor die erste Klammer läuft.
function auftragMit(wurzel, plan) {
  fs.mkdirSync(path.join(wurzel, DEFAULT_LOCK_FOLDER_NAME), { recursive: true });
  return {
    bereichsWurzel: wurzel,
    sperren: [],
    vorbereiten: async () => ({
      ok: true,
      vorgang: 21,
      zeitpunkt: ZEITPUNKT,
      herkunft: HERKUNFT,
      plan: { belege: [], ...plan },
    }),
  };
}

describe('Absichts-Protokoll: Einlesen eines Pakets (4T-002771)', () => {
  it('legt eine Datei mit Bytes an, Zeichen für Zeichen, ohne Schattenkopie', async () => {
    const wurzel = bereich();
    const bild = path.join(wurzel, 'cover.png');
    const bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 255, 10, 13]);

    const ergebnis = await klammer().fuehreAuftragDurch(
      auftragMit(wurzel, { dateien: [{ pfad: bild, gelesen: null, neu: bytes, anlegen: true }] }),
    );

    expect(ergebnis.ok, JSON.stringify(ergebnis.lagen)).toBe(true);
    expect([...fs.readFileSync(bild)]).toEqual([...bytes]);
    expect(fs.readdirSync(wurzel).sort()).toEqual([DEFAULT_LOCK_FOLDER_NAME, 'cover.png'].sort());
    expect(fs.readdirSync(path.join(wurzel, DEFAULT_LOCK_FOLDER_NAME))).toEqual([]);
  });

  it('nimmt Bytes nur beim Anlegen an', async () => {
    const wurzel = bereich();
    const bild = lege(wurzel, 'cover.png', 'alt');
    const plan = { dateien: [{ pfad: bild, gelesen: 'alt', neu: Uint8Array.from([1]) }] };

    await expect(klammer().fuehreAuftragDurch(auftragMit(wurzel, plan))).rejects.toThrow(TypeError);
    expect(fs.readFileSync(bild, 'utf8')).toBe('alt');
  });

  it('führt einen Plan allein mit Dateien für den Papierkorb aus', async () => {
    const wurzel = bereich();
    const notiz = lege(wurzel, 'Notiz.md', 'angelegt\n');
    const korb = path.join(wurzel, 'Korb');
    fs.mkdirSync(korb);
    const papierkorb = async (pfad) => {
      fs.renameSync(pfad, path.join(korb, path.basename(pfad)));
      return { ok: true };
    };

    const ergebnis = await klammer(papierkorb).fuehreAuftragDurch(
      auftragMit(wurzel, { dateien: [], entsorgen: [{ pfad: notiz, gelesen: 'angelegt\n' }] }),
    );

    expect(ergebnis.ok, JSON.stringify(ergebnis.lagen)).toBe(true);
    expect(ergebnis.entsorgt).toEqual([notiz]);
    expect(fs.existsSync(notiz)).toBe(false);
    expect(fs.readdirSync(korb)).toEqual(['Notiz.md']);
  });
});
