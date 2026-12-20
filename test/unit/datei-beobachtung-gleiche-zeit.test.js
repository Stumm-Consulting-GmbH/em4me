// 4T-002932 AK6 (Fehler 4 der Abnahme vom 2026-11-28): Wird eine geöffnete
// Datei von außen durch eine Kopie mit gleicher Änderungszeit überschrieben,
// erfährt das Fenster davon und lädt nach.
//
// **Anlass.** Die Bibliothek der Datei-Beobachtung (chokidar) meldet eine
// Änderung im Betrieb mit Datei-Ereignissen nur, wenn die Änderungszeit von der
// zuletzt gesehenen abweicht oder die Zugriffszeit nicht jünger ist als sie
// (`node_modules/chokidar/handler.js`, `_handleFile`). Eine Kopie, die die
// Änderungszeit der Quelle mitnimmt, trägt dieselbe Zeit wie der Stand davor;
// die Bibliothek verwirft das Ereignis, und das Fenster zeigt weiter den alten
// Inhalt samt alter Gliederung.
//
// **Was geprüft wird.** An der echten Beobachtung mit einer Fenster-Attrappe:
// Neuer Inhalt mit der alten Änderungszeit, gleich lang und anders lang, kommt
// als 'file:changed' an, ebenso neuer Inhalt mit einer älteren Änderungszeit
// und die Gegenprobe mit neuer Änderungszeit. Derselbe Inhalt mit neuer
// Änderungszeit und ein bloßer Wechsel der Zugriffszeit melden nichts. Inhalt
// und Zeiten werden im selben Takt geschrieben, damit die Beobachtung nur den
// Endstand sieht, wie bei einer Kopie, die ihre Zeiten beim Schließen setzt.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

async function warteBis(bedingung, frist = 4000) {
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beobachtung-gleiche-zeit-'));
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

// Eine Datei mit fester Änderungszeit in der Vergangenheit, von einem Fenster
// beobachtet.
const ALT = new Date('2026-11-01T10:00:00Z');
async function beobachtet() {
  const datei = path.join(dir, 'Notiz.md');
  fs.writeFileSync(datei, '# Alt\n\nAlter Inhalt\n', 'utf8');
  fs.utimesSync(datei, ALT, ALT);
  const f = fenster();
  beobachtung = createFileWatching({ windows: () => new Map([[1, f]]) });
  beobachtung.watchFile(datei, 1);
  // Die Beobachtung braucht einen Augenblick, bis sie Ereignisse liefert.
  await pause(400);
  return { datei, f };
}

// Wie eine Kopie: neuer Inhalt, Änderungszeit der Quelle, Zugriff jetzt.
function kopiereMitZeit(datei, inhalt, mtime) {
  fs.writeFileSync(datei, inhalt, 'utf8');
  fs.utimesSync(datei, new Date(), mtime);
}

describe('Datei-Beobachtung: Kopie von außen mit gleicher Änderungszeit (4T-002932 AK6)', () => {
  it('meldet neuen Inhalt gleicher Länge mit der alten Änderungszeit', async () => {
    const { datei, f } = await beobachtet();
    kopiereMitZeit(datei, '# Neu\n\nNeuer Inhalt\n', ALT);
    expect(fs.statSync(datei).mtimeMs).toBe(ALT.getTime());
    expect(await warteBis(() => f.meldungen.length > 0)).toBe(true);
    expect(f.meldungen).toEqual([['file:changed', datei]]);
  });

  it('meldet neuen Inhalt anderer Länge mit der alten Änderungszeit', async () => {
    const { datei, f } = await beobachtet();
    kopiereMitZeit(datei, '# Neu\n\nNeuer, längerer Inhalt mit Gliederung\n\n## Zwei\n', ALT);
    expect(await warteBis(() => f.meldungen.length > 0)).toBe(true);
    expect(f.meldungen).toEqual([['file:changed', datei]]);
  });

  it('Gegenprobe: meldet eine Kopie mit neuer Änderungszeit', async () => {
    const { datei, f } = await beobachtet();
    kopiereMitZeit(datei, '# Neu\n\nNeuer Inhalt\n', new Date());
    expect(await warteBis(() => f.meldungen.length > 0)).toBe(true);
    expect(f.meldungen).toEqual([['file:changed', datei]]);
  });

  it('meldet neuen Inhalt mit einer älteren Änderungszeit', async () => {
    const { datei, f } = await beobachtet();
    kopiereMitZeit(datei, '# Neu\n\nNeuer Inhalt\n', new Date('2026-10-01T10:00:00Z'));
    expect(await warteBis(() => f.meldungen.length > 0)).toBe(true);
    expect(f.meldungen).toEqual([['file:changed', datei]]);
  });

  it('meldet nichts, wenn derselbe Inhalt mit neuer Änderungszeit geschrieben wird', async () => {
    const { datei, f } = await beobachtet();
    kopiereMitZeit(datei, '# Alt\n\nAlter Inhalt\n', new Date());
    await pause(1200);
    expect(f.meldungen).toEqual([]);
  });

  // Zweitblick der Behebungen, Runde 1, Nr. 1, und Runde 2, Nr. 1: Scheitert
  // eine Meldung, bleibt die Beobachtung wirksam, der Fehlschlag steht im
  // Protokoll, und derselbe Inhalt gilt nicht als gesehen. Die nächste Prüfung,
  // hier ausgelöst durch eine neue Änderungszeit bei gleichem Inhalt, meldet
  // ihn deshalb genau einmal. Ohne den Fang bliebe die Kette abgelehnt; mit
  // dem Merken vor der Meldung fände die nächste Prüfung nichts Neues.
  it('eine Änderung, deren Meldung scheitert, meldet die nächste Prüfung', async () => {
    const datei = path.join(dir, 'Notiz.md');
    fs.writeFileSync(datei, '# Alt\n\nAlter Inhalt\n', 'utf8');
    fs.utimesSync(datei, ALT, ALT);
    const f = fenster();
    let aufrufe = 0;
    const warnungen = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const gescheitert = () =>
      warnungen.mock.calls.some((z) => String(z[0]).includes('Prüfung gescheitert'));
    try {
      beobachtung = createFileWatching({
        windows: () => {
          aufrufe += 1;
          if (aufrufe === 1) throw new Error('Fenster-Liste nicht lesbar');
          return new Map([[1, f]]);
        },
      });
      beobachtung.watchFile(datei, 1);
      await pause(400);
      const neu = '# Neu\n\nNeuer Inhalt\n';
      kopiereMitZeit(datei, neu, ALT);
      expect(await warteBis(() => aufrufe >= 1)).toBe(true);
      // 4T-003127: Gewartet wird auf den Eintrag der gescheiterten Prüfung, nicht
      // eine feste Zeit. Erst danach ist die Kette für die nächste Prüfung frei.
      expect(await warteBis(gescheitert)).toBe(true);
      kopiereMitZeit(datei, neu, new Date());
      expect(await warteBis(() => f.meldungen.length > 0)).toBe(true);
      await pause(800);
      expect(f.meldungen).toEqual([['file:changed', datei]]);
    } finally {
      warnungen.mockRestore();
    }
  });

  it('meldet nichts, wenn nur die Zugriffszeit wechselt', async () => {
    const { datei, f } = await beobachtet();
    fs.utimesSync(datei, new Date(), ALT);
    await pause(1200);
    expect(f.meldungen).toEqual([]);
  });
});
