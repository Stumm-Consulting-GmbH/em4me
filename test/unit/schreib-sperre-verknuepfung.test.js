// 4T-003184 (Epic 3E-000492, Story 4S-001262): Eine Verknüpfung an der Stelle
// der Schreib-Sperre, eingesetzt zwischen der Prüfung und dem Öffnen.
//
// Zwei Teile: das Verhalten von Windows an den Öffnungs-Flags (S1 bis S6, reines
// `node:fs`), von dem der Weg der Behebung abhängt, und der Wettlauf am Baustein.
// Symbolische Verknüpfungen brauchen unter Windows ein eigenes Recht. Ohne es
// werden die Fälle übersprungen; ein übersprungener Fall belegt nichts.
//
// Seit der Behebung (Weg B) öffnet der Baustein mit `O_EXCL`. Die Fälle S1, S2
// und S6 halten das Verhalten ohne `O_EXCL` fest, das den Weg begründet; S7 und
// S8 belegen die Behandlung einer schon vorhandenen Sperr-Datei mit einem
// Halter in einem zweiten Prozess bzw. ohne Halter.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import { AUFRAEUM_ZEITLIMIT, PROZESS_ZEITLIMIT } from '../zeitlimits.js';

// Über `createRequire`, damit Prüfung und Baustein dasselbe Modul-Objekt sehen
// (Muster test/unit/schreib-sperre.test.js).
const require = createRequire(import.meta.url);
const sperre = require('../../src/main/documents/schreib-sperre.js');
const { sperrPfadFuer, SPERR_MARKE } = require('../../src/main/documents/atomic-write.js');

const { GRIFF_FASSUNG, GRIFF_FLAGS, O_TEMPORARY } = sperre;
const { O_EXCL } = fs.constants;
const MIT_EXCL = GRIFF_FLAGS | O_EXCL;
// Die Flags vor der Behebung.
const OHNE_EXCL = GRIFF_FLAGS & ~O_EXCL;
const WINDOWS = process.platform === 'win32';

// S7 startet eine zweite Instanz als Kindprozess und trägt das Limit dafür.
vi.setConfig({ testTimeout: PROZESS_ZEITLIMIT, hookTimeout: AUFRAEUM_ZEITLIMIT });
const HELFER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schreib-sperre-helfer.js');
const KIND_WARTEN = { timeout: PROZESS_ZEITLIMIT, interval: 5 };

let wurzel;
let a;
let stelle;
let ziel;
let griffe;
let kinder;

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-sperre-verknuepfung-'));
  a = path.join(wurzel, 'a.md');
  fs.writeFileSync(a, 'alt');
  stelle = sperrPfadFuer(a);
  ziel = path.join(wurzel, 'wertvoll.txt');
  griffe = [];
  kinder = [];
  sperre._warnungenVergessen();
});

afterEach(async () => {
  for (const k of kinder) {
    if (k.kind.exitCode === null && k.kind.signalCode === null) k.kind.kill('SIGKILL');
    await k.ende;
  }
  vi.restoreAllMocks();
  for (const fd of griffe) fs.closeSync(fd);
  fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

function oeffne(pfad, flags) {
  const fd = fs.openSync(pfad, flags);
  griffe.push(fd);
  return fd;
}

function schliesse(fd) {
  griffe.splice(griffe.indexOf(fd), 1);
  fs.closeSync(fd);
}

const codeVon = (handgriff) => {
  try {
    handgriff();
    return 'gelungen';
  } catch (err) {
    return err.code;
  }
};

function darfVerknuepfen() {
  const probe = path.join(wurzel, 'probe');
  try {
    fs.symlinkSync(ziel, probe, 'file');
  } catch (err) {
    if (err.code === 'EPERM') return false;
    throw err;
  }
  fs.unlinkSync(probe);
  return true;
}

// Die zweite Instanz aus test/unit/schreib-sperre-helfer.js: nimmt die Sperre
// von `datei` mit der Fassung des Moduls und hält sie bis «freigeben».
async function starteHalter(datei) {
  const kind = fork(HELFER, [datei, 'griff'], { silent: true, execArgv: [] });
  const nachrichten = [];
  kind.on('message', (m) => nachrichten.push(m));
  const ende = new Promise((r) => kind.once('exit', (code, signal) => r({ code, signal })));
  kinder.push({ kind, ende });
  const warte = (art) =>
    vi.waitFor(() => {
      const m = nachrichten.find((x) => x.art === art || x.art === 'fehler');
      if (!m) throw new Error(`Kindprozess: noch keine Nachricht «${art}»`);
      if (m.art === 'fehler') throw new Error(`Kindprozess: ${m.meldung}`);
      return m;
    }, KIND_WARTEN);
  expect((await warte('gehalten')).ok).toBe(true);
  return { warte, sende: (m) => kind.send(m) };
}

const OHNE_RECHT = 'kein Recht zum Anlegen von Verknüpfungen: nicht belegt';
const istVerknuepfung = (p) => fs.lstatSync(p).isSymbolicLink();

describe.skipIf(!WINDOWS)('Öffnungs-Flags unter Windows (S1 bis S6)', () => {
  it('S1: das Schließen löscht das Ziel einer Verknüpfung, nicht sie selbst', (ctx) => {
    if (!darfVerknuepfen()) return ctx.skip(OHNE_RECHT);
    fs.writeFileSync(ziel, 'wertvoll');
    fs.symlinkSync(ziel, stelle, 'file');
    schliesse(oeffne(stelle, OHNE_EXCL));
    expect(fs.existsSync(ziel)).toBe(false);
    expect(istVerknuepfung(stelle)).toBe(true);
  });

  it('S2: ein fehlendes Ziel entsteht beim Öffnen und ist nach dem Schließen weg', (ctx) => {
    if (!darfVerknuepfen()) return ctx.skip(OHNE_RECHT);
    fs.symlinkSync(ziel, stelle, 'file');
    const fd = oeffne(stelle, OHNE_EXCL);
    expect(fs.existsSync(ziel)).toBe(true);
    schliesse(fd);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(istVerknuepfung(stelle)).toBe(true);
  });

  it('S3: mit O_EXCL scheitert das Öffnen, das vorhandene Ziel bleibt', (ctx) => {
    if (!darfVerknuepfen()) return ctx.skip(OHNE_RECHT);
    fs.writeFileSync(ziel, 'wertvoll');
    fs.symlinkSync(ziel, stelle, 'file');
    expect(codeVon(() => schliesse(oeffne(stelle, MIT_EXCL)))).toBe('EEXIST');
    expect(fs.readFileSync(ziel, 'utf8')).toBe('wertvoll');
  });

  // Gemessen in der Prüfmaschine am 2026-12-18: Bei fehlendem Ziel folgt das
  // Öffnen der Verknüpfung auch mit O_EXCL und legt dort für die Dauer des
  // Griffs eine leere Datei an; das Schließen entfernt sie wieder.
  it('S4: mit O_EXCL entsteht ein fehlendes Ziel nur für die Dauer des Griffs', (ctx) => {
    if (!darfVerknuepfen()) return ctx.skip(OHNE_RECHT);
    fs.symlinkSync(ziel, stelle, 'file');
    const fd = oeffne(stelle, MIT_EXCL);
    expect(fs.existsSync(ziel)).toBe(true);
    schliesse(fd);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(istVerknuepfung(stelle)).toBe(true);
  });

  it('S5: eine gehaltene Sperre antwortet mit O_EXCL EEXIST, ohne O_EXCL EBUSY', () => {
    oeffne(stelle, GRIFF_FLAGS);
    expect(codeVon(() => oeffne(stelle, MIT_EXCL))).toBe('EEXIST');
    expect(codeVon(() => oeffne(stelle, OHNE_EXCL))).toBe('EBUSY');
  });

  it('S5: eine liegen gebliebene Sperr-Datei ohne Halter antwortet mit O_EXCL ebenso', () => {
    fs.writeFileSync(stelle, '');
    expect(codeVon(() => oeffne(stelle, MIT_EXCL))).toBe('EEXIST');
    // Ohne O_EXCL nähme ein Griff sie und räumte sie beim Schließen weg.
    schliesse(oeffne(stelle, OHNE_EXCL));
    expect(fs.existsSync(stelle)).toBe(false);
  });

  it('S6: ohne O_TEMPORARY scheitert das Entfernen des Namens, solange ein zweiter hält', () => {
    const ohneLoeschen = OHNE_EXCL & ~O_TEMPORARY;
    schliesse(oeffne(stelle, ohneLoeschen));
    expect(fs.existsSync(stelle)).toBe(true);
    oeffne(stelle, ohneLoeschen);
    expect(codeVon(() => fs.unlinkSync(stelle))).toBe('EBUSY');
    expect(fs.existsSync(stelle)).toBe(true);
  });
});

describe.skipIf(!WINDOWS)('Schon vorhandene Sperr-Datei (S7, S8)', () => {
  it('die Flags des Bausteins enthalten O_EXCL', () => {
    expect(GRIFF_FLAGS & O_EXCL).toBe(O_EXCL);
  });

  it('S7: hält eine zweite Instanz die Sperre, scheitert das Entfernen, und es gilt «belegt»', async () => {
    const halter = await starteHalter(a);
    expect(fs.existsSync(stelle)).toBe(true);
    expect(codeVon(() => fs.unlinkSync(stelle))).toBe('EBUSY');
    expect(fs.existsSync(stelle)).toBe(true);
    const zweite = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 0 });
    expect(zweite.ok).toBe(false);
    // Die Sperr-Datei der ersten Instanz steht unverändert.
    expect(fs.existsSync(stelle)).toBe(true);
    halter.sende({ art: 'freigeben' });
    await halter.warte('frei');
    const danach = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 1000 });
    expect(danach.ok).toBe(true);
    danach.freigeben();
  });

  it('S8: eine liegen gebliebene Sperr-Datei ohne Halter hindert die Sperre nicht', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fs.writeFileSync(stelle, '');
    const ergebnis = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 0 });
    expect(ergebnis.ok).toBe(true);
    // Die Sperre hält einen eigenen, exklusiven Griff an der Stelle.
    expect(codeVon(() => oeffne(stelle, OHNE_EXCL))).toBe('EBUSY');
    ergebnis.freigeben();
    expect(fs.existsSync(stelle)).toBe(false);
    expect(warnung).not.toHaveBeenCalled();
  });

  // Kehrt die Sperr-Datei nach jedem Entfernen sofort wieder, entfernt der Weg
  // höchstens dreimal ohne Warten dazwischen und schreibt dann ohne Sperre.
  it('eine immer wiederkehrende Sperr-Datei wird höchstens dreimal entfernt', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fs.writeFileSync(stelle, '');
    const entfernen = vi.spyOn(fs, 'unlink').mockImplementation((p, rueckruf) => rueckruf(null));
    const ergebnis = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 0 });
    if (ergebnis.ok) ergebnis.freigeben();
    expect(entfernen).toHaveBeenCalledTimes(3);
    expect(warnung).toHaveBeenCalledTimes(1);
    expect(String(warnung.mock.calls[0][2])).toBe('sperr-datei-kehrt-wieder');
    expect(fs.existsSync(stelle)).toBe(true);
  });

  // Findet das Entfernen die Datei schon fort (`ENOENT`), zählt das mit, sonst
  // endete die Schleife unter dichtem Wettbewerb nicht.
  it('ein Entfernen, das die Datei schon fort findet, zählt mit', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fs.writeFileSync(stelle, '');
    const fort = Object.assign(new Error('fort'), { code: 'ENOENT' });
    const entfernen = vi.spyOn(fs, 'unlink').mockImplementation((p, rueckruf) => rueckruf(fort));
    const ergebnis = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 0 });
    if (ergebnis.ok) ergebnis.freigeben();
    expect(entfernen).toHaveBeenCalledTimes(3);
    expect(String(warnung.mock.calls[0][2])).toBe('sperr-datei-kehrt-wieder');
  });

  // Nach einem Warten (hier auf «belegt») beginnt die Zählung neu: einmal
  // belegt, danach noch drei Entfernungen ohne Warten, zusammen vier.
  it('nach jedem Warten beginnt die Zählung der Entfernungen neu', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fs.writeFileSync(stelle, '');
    const belegt = Object.assign(new Error('belegt'), { code: 'EBUSY' });
    let aufrufe = 0;
    const entfernen = vi.spyOn(fs, 'unlink').mockImplementation((p, rueckruf) => {
      aufrufe += 1;
      rueckruf(aufrufe === 1 ? belegt : null);
    });
    const ergebnis = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 1000 });
    if (ergebnis.ok) ergebnis.freigeben();
    expect(entfernen).toHaveBeenCalledTimes(4);
    expect(String(warnung.mock.calls[0][2])).toBe('sperr-datei-kehrt-wieder');
  });
});

describe.skipIf(!WINDOWS)('Verknüpfung zwischen Prüfung und Öffnen', () => {
  // Setzt genau in die Lücke ein: nach der Antwort der Prüfung, vor dem Öffnen.
  async function sperreMitEinsatz(einsetzen) {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const echt = fs.lstat;
    let eingesetzt = false;
    vi.spyOn(fs, 'lstat').mockImplementation((p, ...rest) => {
      const rueckruf = rest.pop();
      return echt(p, ...rest, (err, st) => {
        if (!eingesetzt && String(p).endsWith(SPERR_MARKE)) {
          eingesetzt = true;
          einsetzen();
        }
        rueckruf(err, st);
      });
    });
    const ergebnis = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 0 });
    if (ergebnis.ok) ergebnis.freigeben();
    expect(eingesetzt).toBe(true);
  }

  it('AK2: das Ziel bleibt unverändert bestehen', async (ctx) => {
    if (!darfVerknuepfen()) return ctx.skip(OHNE_RECHT);
    fs.writeFileSync(ziel, 'wertvoll');
    await sperreMitEinsatz(() => fs.symlinkSync(ziel, stelle, 'file'));
    expect(fs.existsSync(ziel)).toBe(true);
    expect(fs.readFileSync(ziel, 'utf8')).toBe('wertvoll');
  });

  // Zustands-Fall ohne Rot-Probe: Am Stand vor der Behebung galt dasselbe
  // (Messung W2); während der Sperre steht dort kurz eine leere Datei (S4).
  it('AK3: am Ort eines fehlenden Ziels steht danach keine Datei', async (ctx) => {
    if (!darfVerknuepfen()) return ctx.skip(OHNE_RECHT);
    await sperreMitEinsatz(() => fs.symlinkSync(ziel, stelle, 'file'));
    expect(fs.existsSync(ziel)).toBe(false);
  });

  // Ein zweiter Name derselben Datei braucht kein Recht. Das Löschen trifft hier
  // nur den Namen; der Fall belegt zugleich, dass der Einsatz die Lücke trifft.
  it('ein fester Verweis in der Lücke lässt die Datei bestehen (Gegenprobe)', async () => {
    fs.writeFileSync(ziel, 'wertvoll');
    await sperreMitEinsatz(() => fs.linkSync(ziel, stelle));
    expect(fs.existsSync(stelle)).toBe(false);
    expect(fs.readFileSync(ziel, 'utf8')).toBe('wertvoll');
  });
});
