// 4T-002958 (Epic 3E-000269): Das Ausgeben einer Datenbank als Paket weist ein
// Ziel in einem geschützten Ordner nach dem Speichern-Dialog ab, bevor es
// Kennung und Stand in den Steckbrief des Erstellers oder die Paket-Datei
// schreibt, und öffnet den Dialog danach erneut, im Benutzerordner, sobald der
// Ordner des ersten Vorschlags abgewiesen ist.
//
// Am echten Handler mit echten Dateien in Temp-Ordnern; die Prüfung der
// geschützten Ordner (`checkTarget` aus `channel-guard.js`) ist eine Attrappe,
// die einen Ordner oder eine Liste von Ordnern als geschützt meldet. Die Meldung
// selbst und ihre Texte prüft `test/unit/dialog-wege-geschuetzte-ordner.test.js`.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { registerDatabasePaketExportIpc } from '../../src/main/ipc/database-paket-export.js';
import { lesePaketAngaben } from '../../src/shared/database/paket-steckbrief.js';
import { raeumeAuf, bereich, bibliothek, sichtVon, bytesVon } from './paket-bereich-helfer.js';

afterEach(() => raeumeAuf());

const ALLE = ['Library.md', 'Loans.md', 'Personen/Personen.md'];
const WEITERE = ['Notizen/Idee.md', 'Bilder/cover.png'];

/**
 * Registriert beide Kanäle gegen einen Bereich.
 *
 * @param {object} p
 * @param {string} p.wurzel Bereichs-Wurzel.
 * @param {Array<string|undefined>} p.antworten Was der Speichern-Dialog der
 *   Reihe nach liefert; `undefined` heißt Abbrechen.
 * @param {string|string[]} p.geschuetzt Der Ordner oder die Ordner, die die
 *   Prüfung abweist.
 */
async function aufbau({ wurzel, antworten, geschuetzt }) {
  const sicht = await sichtVon(wurzel);
  const kanaele = new Map();
  const aufrufe = { speichern: [], meldungen: [], pruefungen: [] };
  const dialog = {
    showSaveDialog: async (_fenster, optionen) => {
      aufrufe.speichern.push(optionen);
      const ziel = antworten.shift();
      return ziel ? { canceled: false, filePath: ziel } : { canceled: true };
    },
    showMessageBox: async (_fenster, optionen) => {
      aufrufe.meldungen.push(optionen);
      return { response: 0 };
    },
  };
  const checkTarget = async (kanal, ziel, umfang) => {
    aufrufe.pruefungen.push([kanal, ziel, umfang]);
    return [].concat(geschuetzt).some((ordner) => path.dirname(ziel) === path.resolve(ordner))
      ? { ok: false, error: 'guard:protectedFolder' }
      : null;
  };
  registerDatabasePaketExportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    app: { getName: () => 'EM4me' },
    dialog,
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => ({ status: 'ready', sicht }),
      ungespeichertePfadeUnter: () => [],
    },
    fullVersion: () => '1.0.0',
    tForWindow: (_fenster, key) => key,
    datenbankAktiv: () => true,
    checkTarget,
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  return { ruf, aufrufe };
}

async function gibAus(ruf) {
  const liste = await ruf('database:paketWahl');
  expect(liste.ok).toBe(true);
  return ruf('database:exportPaket', {
    tabellenMitDaten: ALLE,
    weitere: WEITERE,
    aenderungsbelege: 'none',
    bestaetigt: false,
    signatur: liste.signatur,
  });
}

describe('Paket ausgeben: Ziel in einem geschützten Ordner (4T-002958)', () => {
  it('weist das Ziel ab, meldet es und schreibt weder Steckbrief noch Paket-Datei', async () => {
    const { wurzel, pfade } = bibliothek();
    const geschuetzt = bereich();
    const ziel = path.join(geschuetzt, 'Paket.em4db');
    const vorher = bytesVon(pfade.steckbrief);
    const { ruf, aufrufe } = await aufbau({ wurzel, antworten: [ziel, undefined], geschuetzt });

    expect(await gibAus(ruf)).toEqual({ ok: false, code: 'abgebrochen' });
    expect(aufrufe.pruefungen).toEqual([['database:exportPaket', path.resolve(ziel), 'write']]);
    expect(aufrufe.meldungen).toHaveLength(1);
    expect(aufrufe.meldungen[0].title).toBe('area.protectedFolderTitle');
    expect(aufrufe.meldungen[0].detail).toBe(path.resolve(ziel));
    expect(bytesVon(pfade.steckbrief).equals(vorher)).toBe(true);
    expect(fs.existsSync(ziel)).toBe(false);
    // Der Dialog öffnet erneut, mit dem Namen im Ordner des ersten Vorschlags.
    expect(aufrufe.speichern).toHaveLength(2);
    const vorschlagsOrdner = path.dirname(path.resolve(wurzel));
    expect(aufrufe.speichern[1].defaultPath).toBe(path.join(vorschlagsOrdner, 'Paket.em4db'));
    expect((await ruf('database:paketWahl')).naechsterStand).toBe(1);
  });

  it('Gegenprobe: ein freies Ziel nach der Abweisung bekommt das Paket', async () => {
    const { wurzel, pfade } = bibliothek();
    const geschuetzt = bereich();
    const frei = path.join(bereich(), 'Frei.em4db');
    const { ruf, aufrufe } = await aufbau({
      wurzel,
      antworten: [path.join(geschuetzt, 'Paket.em4db'), frei],
      geschuetzt,
    });

    const antwort = await gibAus(ruf);
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht.pfad).toBe(path.resolve(frei));
    expect(fs.existsSync(frei)).toBe(true);
    expect(fs.existsSync(path.join(geschuetzt, 'Paket.em4db'))).toBe(false);
    expect(aufrufe.meldungen).toHaveLength(1);
    expect(lesePaketAngaben(fs.readFileSync(pfade.steckbrief, 'utf8')).revision).toBe(1);
  });

  it('schlägt nach einer Abweisung im Ordner des ersten Vorschlags den Benutzerordner vor', async () => {
    const { wurzel, pfade } = bibliothek();
    // Der Ordner des ersten Vorschlags ist der gemeinsame Temp-Ordner; der Name
    // ist je Lauf eindeutig, und ein Rest wird abgeräumt, auch wenn der Fall rot ist.
    const vorschlagsOrdner = path.dirname(path.resolve(wurzel));
    const name = `Oben-${process.pid}-${Date.now()}.em4db`;
    const ziel = path.join(vorschlagsOrdner, name);
    const vorher = bytesVon(pfade.steckbrief);
    const { ruf, aufrufe } = await aufbau({
      wurzel,
      antworten: [ziel, undefined],
      geschuetzt: vorschlagsOrdner,
    });

    try {
      expect(await gibAus(ruf)).toEqual({ ok: false, code: 'abgebrochen' });
      expect(aufrufe.speichern[1].defaultPath).toBe(path.join(os.homedir(), name));
      expect(fs.existsSync(ziel)).toBe(false);
      expect(bytesVon(pfade.steckbrief).equals(vorher)).toBe(true);
    } finally {
      fs.rmSync(ziel, { force: true });
    }
  });

  it('schlägt nach zwei Abweisungen den Benutzerordner vor, nicht wieder den ersten Ordner', async () => {
    // Review-Befund Z2 vom 2026-11-28: erst der Ordner des ersten Vorschlags
    // abgewiesen, danach ein zweiter Ordner; der dritte Vorschlag bleibt im
    // Benutzerordner und kehrt nicht in den Ordner des ersten Vorschlags zurück.
    const { wurzel, pfade } = bibliothek();
    const vorschlagsOrdner = path.dirname(path.resolve(wurzel));
    const zweiter = bereich();
    const name = `Oben-${process.pid}-${Date.now()}.em4db`;
    const erstesZiel = path.join(vorschlagsOrdner, name);
    const vorher = bytesVon(pfade.steckbrief);
    const { ruf, aufrufe } = await aufbau({
      wurzel,
      antworten: [erstesZiel, path.join(zweiter, 'Zweit.em4db'), undefined],
      geschuetzt: [vorschlagsOrdner, zweiter],
    });

    try {
      expect(await gibAus(ruf)).toEqual({ ok: false, code: 'abgebrochen' });
      expect(aufrufe.meldungen).toHaveLength(2);
      expect(aufrufe.speichern).toHaveLength(3);
      expect(aufrufe.speichern[1].defaultPath).toBe(path.join(os.homedir(), name));
      expect(aufrufe.speichern[2].defaultPath).toBe(path.join(os.homedir(), 'Zweit.em4db'));
      expect(fs.existsSync(erstesZiel)).toBe(false);
      expect(fs.existsSync(path.join(zweiter, 'Zweit.em4db'))).toBe(false);
      expect(bytesVon(pfade.steckbrief).equals(vorher)).toBe(true);
    } finally {
      fs.rmSync(erstesZiel, { force: true });
    }
  });
});
