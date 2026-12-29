// 4T-003269 (Bündel 3E-000500, Story 4S-000005): Drei Lagen, in denen die
// Datei-Beobachtung eine Änderung von außen verlor. Die Fenster zeigten dann
// weiter den alten Stand, und das nächste Speichern konnte die fremde Änderung
// überschreiben:
//
// 1. Umbenennen, während eine Meldung aussteht: Die neue Beobachtung nahm den
//    schon geänderten Inhalt als gesehen, und das gescheiterte Fenster war
//    vergessen.
// 2. Die Meldung eines geänderten Folgeteils (`meldeDateiAenderung`) scheitert
//    an einem Fenster: Niemand holte sie nach.
// 3. Umstellung auf den Abfrage-Betrieb kurz nach einer Änderung: wie Lage 1,
//    ohne Umbenennen.
//
// Echte Beobachtung (chokidar) an echten Dateien, Fenster als Attrappen; das
// Muster stammt aus datei-beobachtung-anderes-fenster.test.js.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BEOBACHTUNG_ZEITLIMIT } from '../zeitlimits.js';

vi.setConfig({ testTimeout: BEOBACHTUNG_ZEITLIMIT });

const require = createRequire(import.meta.url);
const netzPfade = require('../../src/main/documents/network-paths.js');
const selbstSchreib = require('../../src/main/documents/self-write.js');
const fsp = require('node:fs/promises');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');

const ALT = '# Notiz\n';
const NEU = '# Notiz\n\nVon außen\n';
// Länger als der Nachlauf des rohen Ereignisses samt Prüfung.
const RUHE_MS = 1000;

let dir;
let datei;
let ziel;
let beobachtung;
let warnungen;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function warteBis(bedingung, frist = 8000) {
  const ende = Date.now() + frist;
  while (Date.now() < ende) {
    if (bedingung()) return true;
    await pause(25);
  }
  return bedingung();
}

function fenster() {
  const f = { meldungen: [], ausfall: false, versuche: 0, isDestroyed: () => false };
  f.webContents = {
    send: (...args) => {
      f.versuche += 1;
      if (f.ausfall) throw new Error('Fenster nicht erreichbar');
      f.meldungen.push(args);
    },
  };
  return f;
}

// Zwei Fenster (Kennung 1 und 2) an derselben Datei.
async function zweiFenster() {
  fs.writeFileSync(datei, ALT, 'utf8');
  const f1 = fenster();
  const f2 = fenster();
  const liste = new Map([
    [1, f1],
    [2, f2],
  ]);
  beobachtung = createFileWatching({ windows: () => liste });
  beobachtung.watchFile(datei, 1);
  beobachtung.watchFile(datei, 2);
  await pause(400);
  return { f1, f2 };
}

const benenneUm = () =>
  beobachtung.moveWatchEntry(datei, ziel, async () => {
    fs.renameSync(datei, ziel);
    return { ok: true };
  });

beforeEach(() => {
  selbstSchreib._leeren();
  warnungen = vi.spyOn(console, 'warn').mockImplementation(() => {});
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beobachtung-umzug-'));
  datei = path.join(dir, 'Notiz.md');
  ziel = path.join(dir, 'Notiz2.md');
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (beobachtung) await beobachtung.unwatchAll();
  beobachtung = null;
  selbstSchreib._leeren();
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Windows-Handle: Temp-Rest ist unkritisch */
  }
});

describe('Lage 1: Umbenennen, während eine Meldung aussteht (4T-003269)', () => {
  it('eine Änderung unmittelbar vor dem Umbenennen erreicht beide Fenster unter dem neuen Pfad', async () => {
    const { f1, f2 } = await zweiFenster();
    fs.writeFileSync(datei, NEU, 'utf8');
    await benenneUm();

    expect(await warteBis(() => f1.versuche > 0 && f2.versuche > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', ziel]]);
    expect(f2.meldungen).toEqual([['file:changed', ziel]]);
  });

  it('eine an einem Fenster gescheiterte Meldung wird nach dem Umbenennen nur dort nachgeholt', async () => {
    const { f1, f2 } = await zweiFenster();
    f2.ausfall = true;
    fs.writeFileSync(datei, NEU, 'utf8');
    expect(await warteBis(() => f2.versuche > 0)).toBe(true);
    await pause(RUHE_MS);
    f2.ausfall = false;
    await benenneUm();

    expect(await warteBis(() => f2.meldungen.length > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual([['file:changed', ziel]]);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
  });

  it('scheitert die Bewegung, erreicht die Änderung beide Fenster unter dem alten Pfad', async () => {
    const { f1, f2 } = await zweiFenster();
    fs.writeFileSync(datei, NEU, 'utf8');
    const ergebnis = await beobachtung.moveWatchEntry(datei, ziel, async () => ({ ok: false }));
    expect(ergebnis).toEqual({ ok: false });

    expect(await warteBis(() => f1.versuche > 0 && f2.versuche > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
  });

  // Das Umbenennen speichert einen geänderten Reiter vorher selbst; dessen
  // Meldung steht beim Umbenennen regelmäßig noch aus.
  it('das eigene Speichern unmittelbar vor dem Umbenennen bleibt für das speichernde Fenster still', async () => {
    const { f1, f2 } = await zweiFenster();
    selbstSchreib.merke(datei, NEU, 1);
    fs.writeFileSync(datei, NEU, 'utf8');
    selbstSchreib.abgeschlossen(datei, NEU);
    await benenneUm();

    expect(await warteBis(() => f2.versuche > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([]);
    expect(f2.meldungen).toEqual([['file:changed', ziel, { grund: 'anderesFenster' }]]);
  });

  // Die Prüfung der alten Beobachtung hat den neuen Inhalt schon gelesen, wenn
  // das Umbenennen beginnt. Ginge ihre Meldung noch unter dem alten Pfad hinaus,
  // läse das Fenster eine Datei, die es dort gleich nicht mehr gibt.
  it('eine beim Umbenennen laufende Prüfung meldet nur noch unter dem neuen Pfad', async () => {
    const { f1, f2 } = await zweiFenster();
    const lies = fsp.readFile;
    let gibFrei;
    const tor = new Promise((r) => (gibFrei = r));
    const gelesen = vi.spyOn(fsp, 'readFile').mockImplementation(async (...args) => {
      const inhalt = await lies(...args);
      await tor;
      return inhalt;
    });
    fs.writeFileSync(datei, NEU, 'utf8');
    expect(await warteBis(() => gelesen.mock.calls.length > 0)).toBe(true);
    const umbenannt = benenneUm();
    await pause(50);
    expect(fs.existsSync(ziel)).toBe(false);
    gibFrei();
    await umbenannt;

    expect(await warteBis(() => f1.versuche > 0 && f2.versuche > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', ziel]]);
    expect(f2.meldungen).toEqual([['file:changed', ziel]]);
  });

  // Fenster 2 zeigt noch einen Reiter der gelöschten Datei, deren Namen die
  // umbenannte Datei annimmt. Absicherung: Der Fall war schon vor 4T-003269
  // grün und hält fest, dass die Übernahme ihn nicht stört.
  it('beobachtet ein anderes Fenster schon den neuen Pfad, erreicht die Änderung beide', async () => {
    fs.writeFileSync(datei, ALT, 'utf8');
    fs.writeFileSync(ziel, '# Andere Notiz\n', 'utf8');
    const f1 = fenster();
    const f2 = fenster();
    const liste = new Map([
      [1, f1],
      [2, f2],
    ]);
    beobachtung = createFileWatching({ windows: () => liste });
    beobachtung.watchFile(datei, 1);
    beobachtung.watchFile(ziel, 2);
    await pause(400);
    fs.rmSync(ziel);
    expect(await warteBis(() => f2.meldungen.length > 0)).toBe(true);
    expect(f2.meldungen).toEqual([['file:removed', ziel]]);
    fs.writeFileSync(datei, NEU, 'utf8');
    await benenneUm();

    expect(await warteBis(() => f1.versuche > 0 && f2.versuche > 1, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', ziel]]);
    expect(f2.meldungen.slice(1)).toEqual([['file:changed', ziel]]);
  });

  // Ein Virenscanner kann die Datei unmittelbar vor oder nach dem Umbenennen
  // kurz sperren; der Lese-Fehler ist keine Änderung.
  it.each([
    ['vor', () => datei],
    ['nach', () => ziel],
  ])('ist die Datei %s der Bewegung gesperrt, meldet das Umbenennen nichts', async (_, pfad) => {
    const { f1, f2 } = await zweiFenster();
    const lies = fsp.readFile;
    let gesperrt = 0;
    vi.spyOn(fsp, 'readFile').mockImplementation(async (...args) => {
      if (args[0] === pfad() && gesperrt === 0) {
        gesperrt += 1;
        throw new Error('EBUSY');
      }
      return lies(...args);
    });
    await benenneUm();
    await pause(RUHE_MS);
    expect(gesperrt).toBe(1);
    expect(f1.versuche + f2.versuche).toBe(0);

    fs.writeFileSync(ziel, NEU, 'utf8');
    expect(await warteBis(() => f1.versuche > 0 && f2.versuche > 0)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', ziel]]);
    expect(f2.meldungen).toEqual([['file:changed', ziel]]);
  });

  it('ohne Änderung meldet das Umbenennen nichts, eine spätere Änderung genau einmal', async () => {
    const { f1, f2 } = await zweiFenster();
    await benenneUm();
    await pause(RUHE_MS);
    expect(f1.versuche + f2.versuche).toBe(0);

    fs.writeFileSync(ziel, NEU, 'utf8');
    expect(await warteBis(() => f1.versuche > 0 && f2.versuche > 0)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', ziel]]);
    expect(f2.meldungen).toEqual([['file:changed', ziel]]);
  });
});

// Zieht das Programm nach dem Umbenennen die Zuordnungs-Zeile oder Verweise in
// derselben Datei nach, trägt sie danach einen eigenen Stand ohne Fenster. Die
// noch ungemeldete Änderung steckt darin und fehlt den Fenstern trotzdem.
describe('Das Programm schreibt die Datei selbst, bevor die Meldung hinausging (4T-003269)', () => {
  const schreibeSelbst = (pfad, text) => {
    selbstSchreib.merke(pfad, text);
    fs.writeFileSync(pfad, text, 'utf8');
    selbstSchreib.abgeschlossen(pfad, text);
  };

  it('eine Änderung von außen vor dem Umbenennen erreicht beide Fenster', async () => {
    const { f1, f2 } = await zweiFenster();
    fs.writeFileSync(datei, NEU, 'utf8');
    await benenneUm();
    schreibeSelbst(ziel, `${NEU}nachgezogen\n`);

    expect(await warteBis(() => f1.versuche > 0 && f2.versuche > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', ziel]]);
    expect(f2.meldungen).toEqual([['file:changed', ziel]]);
  });

  it('das Speichern aus einem Fenster vor dem Umbenennen erreicht nur das andere', async () => {
    const { f1, f2 } = await zweiFenster();
    selbstSchreib.merke(datei, NEU, 1);
    fs.writeFileSync(datei, NEU, 'utf8');
    selbstSchreib.abgeschlossen(datei, NEU);
    await benenneUm();
    schreibeSelbst(ziel, `${NEU}nachgezogen\n`);

    expect(await warteBis(() => f2.versuche > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([]);
    expect(f2.meldungen).toEqual([['file:changed', ziel]]);
  });

  it('eine gescheiterte Meldung wird auch ohne Umbenennen nachgeholt', async () => {
    const { f1, f2 } = await zweiFenster();
    f2.ausfall = true;
    fs.writeFileSync(datei, NEU, 'utf8');
    expect(await warteBis(() => f2.versuche > 0)).toBe(true);
    await pause(RUHE_MS);
    f2.ausfall = false;
    schreibeSelbst(datei, `${NEU}nachgezogen\n`);

    expect(await warteBis(() => f2.meldungen.length > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
  });

  it('Gegenprobe: ohne Änderung von außen bleibt das eigene Schreiben still', async () => {
    const { f1, f2 } = await zweiFenster();
    await benenneUm();
    schreibeSelbst(ziel, `${ALT}nachgezogen\n`);
    await pause(RUHE_MS);
    expect(f1.versuche + f2.versuche).toBe(0);
  });

  it('Gegenprobe: eigenes Schreiben vor und nach dem Umbenennen bleibt still', async () => {
    const { f1, f2 } = await zweiFenster();
    schreibeSelbst(datei, NEU);
    await benenneUm();
    schreibeSelbst(ziel, `${NEU}nachgezogen\n`);
    await pause(RUHE_MS);
    expect(f1.versuche + f2.versuche).toBe(0);
  });
});

describe('Lage 2: Die Meldung eines geänderten Folgeteils scheitert (4T-003269)', () => {
  it('wird beim gescheiterten Fenster von selbst nachgeholt, beim anderen nicht wiederholt', async () => {
    const { f1, f2 } = await zweiFenster();
    f2.ausfall = true;
    expect(beobachtung.meldeDateiAenderung(datei)).toBe(1);
    f2.ausfall = false;

    expect(await warteBis(() => f2.meldungen.length > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
  });

  // Die Kopf-Datei trägt den Stand, den Fenster 2 zuletzt selbst gespeichert
  // hat; der Folgeteil ist trotzdem fremd geändert.
  it('auch wenn das gescheiterte Fenster die Kopf-Datei zuletzt selbst gespeichert hat', async () => {
    const { f1, f2 } = await zweiFenster();
    selbstSchreib.merke(datei, ALT, 2);
    f2.ausfall = true;
    expect(beobachtung.meldeDateiAenderung(datei)).toBe(1);
    f2.ausfall = false;

    expect(await warteBis(() => f2.meldungen.length > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
  });

  it('auch über ein Umbenennen hinweg, dann unter dem neuen Pfad', async () => {
    const { f1, f2 } = await zweiFenster();
    f2.ausfall = true;
    beobachtung.meldeDateiAenderung(datei);
    f2.ausfall = false;
    await benenneUm();

    expect(await warteBis(() => f2.meldungen.length > 0, 4000)).toBe(true);
    await pause(RUHE_MS);
    expect(f2.meldungen).toEqual([['file:changed', ziel]]);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
  });

  it('nicht mehr, wenn das Fenster die Datei vorher freigibt', async () => {
    const { f1, f2 } = await zweiFenster();
    f2.ausfall = true;
    beobachtung.meldeDateiAenderung(datei);
    f2.ausfall = false;
    await beobachtung.unwatchFile(datei, 2);

    await pause(RUHE_MS + 200);
    expect(f2.meldungen).toEqual([]);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
  });
});

describe('Lage 3: Umstellung auf den Abfrage-Betrieb kurz nach einer Änderung (4T-003269)', () => {
  it('die Änderung erreicht beide Fenster genau einmal', async () => {
    const { f1, f2 } = await zweiFenster();
    vi.spyOn(netzPfade, 'istNetzPfad').mockReturnValue(true);
    const neueBeobachtung = vi.spyOn(netzPfade, 'watchOptionenFuer');
    fs.writeFileSync(datei, NEU, 'utf8');
    // Die nächste Anmeldung stellt um, bevor die Meldung hinausgegangen ist.
    beobachtung.watchFile(datei, 1);
    await pause(0);
    expect(neueBeobachtung).toHaveBeenCalledWith(datei);
    expect(f1.versuche + f2.versuche).toBe(0);

    expect(await warteBis(() => f1.versuche > 0 && f2.versuche > 0, 5000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
    expect(f2.meldungen).toEqual([['file:changed', datei]]);
    expect(warnungen).not.toHaveBeenCalled();
  });

  // Die alte Beobachtung hat den neuen Inhalt schon gelesen, wenn umgestellt
  // wird. Sie kennt nur ihre eigenen Besitzer; meldete sie noch selbst, bekäme
  // auch ein Fenster die Meldung, das die Datei inzwischen freigegeben hat.
  it('eine beim Umstellen laufende Prüfung meldet nicht mehr an ein Fenster, das die Datei freigibt', async () => {
    const { f1, f2 } = await zweiFenster();
    const lies = fsp.readFile;
    let gibFrei;
    const tor = new Promise((r) => (gibFrei = r));
    const gelesen = vi.spyOn(fsp, 'readFile').mockImplementation(async (...args) => {
      const inhalt = await lies(...args);
      await tor;
      return inhalt;
    });
    fs.writeFileSync(datei, NEU, 'utf8');
    expect(await warteBis(() => gelesen.mock.calls.length > 0)).toBe(true);
    vi.spyOn(netzPfade, 'istNetzPfad').mockReturnValue(true);
    beobachtung.watchFile(datei, 1);
    await beobachtung.unwatchFile(datei, 2);
    await pause(50);
    gibFrei();

    expect(await warteBis(() => f1.versuche > 0, 5000)).toBe(true);
    await pause(RUHE_MS);
    expect(f1.meldungen).toEqual([['file:changed', datei]]);
    expect(f2.meldungen).toEqual([]);
  });
});
