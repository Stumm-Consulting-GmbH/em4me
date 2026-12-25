// 4T-002923 (Story 4S-001262, Epic 3E-000451): Prüfungen der kurzen
// Schreib-Sperre src/main/documents/schreib-sperre.js, ihres Anschlusses im
// Schreib-Baustein und der gemeinsamen Erkennung eigener Hilfsdateien.
//
// Ohne Oberfläche: Die zweite Instanz ist ein Kindprozess in reinem Node
// (`schreib-sperre-helfer.js`), alle Dateien liegen im Temp-Ordner, jeder Fall
// räumt seinen Ordner und seine Kindprozesse.
//
// Die Fälle mit exklusivem Griff laufen nur unter Windows, weil die Laufzeit
// ihn nur dort auswertet; unter Linux sind sie als übersprungen gekennzeichnet.
// Die leere Fassung (AK6) läuft auf jeder Plattform mit vorgegebener Plattform.
//
// Keine Aussage hängt an einer festen Wartezeit: Gewartet wird auf die
// Nachricht des Kindprozesses oder auf einen beobachteten Öffnungs-Versuch.
// Die Module werden über `createRequire` geladen, damit Prüfung und Baustein
// dasselbe Modul-Objekt sehen (Muster test/unit/schreib-reihe.test.js).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import { AUFRAEUM_ZEITLIMIT, PROZESS_ZEITLIMIT } from '../zeitlimits.js';

const require = createRequire(import.meta.url);
const sperre = require('../../src/main/documents/schreib-sperre.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const atomicWrite = require('../../src/main/documents/atomic-write.js');
const platform = require('../../src/shared/platform.js');
const { baueIgnorierRegel } = require('../../src/main/area/area-watch-ignore.js');
const { collectMarkdownFiles } = require('../../src/main/index/scan.js');
const { scanArea } = require('../../src/main/area/area-stats.js');

const { GRIFF_FASSUNG, LEERE_FASSUNG, GRIFF_FLAGS, O_EXLOCK } = sperre;
const { sperrPfadFuer, istEigeneHilfsdatei, SPERR_MARKE } = atomicWrite;
const { inDerReihe, ersetzeVerglichen, setzeSperrFassung, setzeDefinitionsPruefung } = reihe;

// Die Datei startet reale Prozesse und trägt das datei-weite Limit dafür.
vi.setConfig({ testTimeout: PROZESS_ZEITLIMIT, hookTimeout: AUFRAEUM_ZEITLIMIT });

const WINDOWS = process.platform === 'win32';
const HELFER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schreib-sperre-helfer.js');
const KIND_WARTEN = { timeout: PROZESS_ZEITLIMIT, interval: 5 };

let wurzel;
let kinder;

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schreib-sperre-'));
  kinder = [];
  reihe._ruecksetzenFuerPruefungen();
  sperre._warnungenVergessen();
});

afterEach(async () => {
  for (const k of kinder) {
    if (k.kind.exitCode === null && k.kind.signalCode === null) k.kind.kill('SIGKILL');
    await k.ende;
  }
  vi.restoreAllMocks();
  platform.setPlatformForTests(undefined);
  reihe._ruecksetzenFuerPruefungen();
  sperre._warnungenVergessen();
  fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

function datei(name, inhalt) {
  const p = path.join(wurzel, name);
  if (inhalt !== undefined) fs.writeFileSync(p, inhalt, 'utf8');
  return p;
}

const lies = (p) => fs.readFileSync(p, 'utf8');

// Startet die zweite Instanz, die die Sperre von `ziel` nimmt und hält.
async function starteHalter(ziel, variante = 'griff') {
  const kind = fork(HELFER, [ziel, variante], { silent: true, execArgv: [] });
  const nachrichten = [];
  kind.on('message', (m) => nachrichten.push(m));
  const ende = new Promise((r) => kind.once('exit', (code, signal) => r({ code, signal })));
  const eintrag = { kind, ende };
  kinder.push(eintrag);
  const warte = (art) =>
    vi.waitFor(() => {
      const m = nachrichten.find((x) => x.art === art || x.art === 'fehler');
      if (!m) throw new Error(`Kindprozess: noch keine Nachricht «${art}»`);
      if (m.art === 'fehler') throw new Error(`Kindprozess: ${m.meldung}`);
      return m;
    }, KIND_WARTEN);
  const gehalten = await warte('gehalten');
  expect(gehalten.ok).toBe(true);
  return { ...eintrag, warte, sende: (m) => kind.send(m) };
}

// Zeichnet jeden Öffnungs-Versuch einer Sperr-Datei mit seinem Ausgang auf.
function beobachteOeffnen() {
  const versuche = [];
  const echt = fs.open;
  vi.spyOn(fs, 'open').mockImplementation((...args) => {
    const rueckruf = args.pop();
    const p = String(args[0]);
    return echt(...args, (err, fd) => {
      if (p.endsWith(SPERR_MARKE))
        versuche.push({ name: path.basename(p), code: err ? err.code : 'ok' });
      rueckruf(err, fd);
    });
  });
  return versuche;
}

// Schlägt jeden Öffnungs-Versuch einer Sperr-Datei mit `code` fehl.
function oeffnenScheitertMit(code) {
  const echt = fs.open;
  vi.spyOn(fs, 'open').mockImplementation((...args) => {
    const rueckruf = args.pop();
    if (!String(args[0]).endsWith(SPERR_MARKE)) return echt(...args, rueckruf);
    const err = new Error(`${code}: geprüfter Fehlschlag`);
    err.code = code;
    return process.nextTick(() => rueckruf(err));
  });
}

describe('Name der Sperr-Datei und Fassung je Plattform (Plan 1, 2; AK6)', () => {
  it('die Sperr-Datei liegt im Ordner des Dokuments und folgt dem Muster', () => {
    const p = sperrPfadFuer(path.join(wurzel, 'Notiz.md'));
    expect(p).toBe(path.join(wurzel, '.Notiz.md.em4me-schreibsperre'));
    expect(istEigeneHilfsdatei(path.basename(p))).toBe(true);
    expect(atomicWrite.istSchattenkopie(path.basename(p))).toBe(false);
  });

  it('die Fassung folgt der Plattform, auch beim Laden des Bausteins', () => {
    expect(sperre.fassungFuerPlattform('win32')).toBe(GRIFF_FASSUNG);
    expect(sperre.fassungFuerPlattform('linux')).toBe(LEERE_FASSUNG);
    expect(sperre.fassungFuerPlattform('darwin')).toBe(LEERE_FASSUNG);
    platform.setPlatformForTests('linux');
    expect(sperre.fassungFuerPlattform()).toBe(LEERE_FASSUNG);
    platform.setPlatformForTests('win32');
    expect(sperre.fassungFuerPlattform()).toBe(GRIFF_FASSUNG);
    expect(reihe.STANDARD_SPERR_FASSUNG).toBe(WINDOWS ? GRIFF_FASSUNG : LEERE_FASSUNG);
  });

  it('AK6: unter Linux keine Sperre, kein Öffnen, der Vergleich greift', async () => {
    platform.setPlatformForTests('linux');
    const versuche = beobachteOeffnen();
    setzeSperrFassung(sperre.fassungFuerPlattform());
    const a = datei('a.md', 'alt');
    const ok = await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    expect(ok.ok).toBe(true);
    const abgewiesen = await inDerReihe(a, () =>
      ersetzeVerglichen(a, 'x', { erwartet: 'veraltet' }),
    );
    expect(abgewiesen).toEqual({ ok: false, reason: 'conflict' });
    expect(lies(a)).toBe('neu');
    expect(versuche).toEqual([]);
    expect(fs.readdirSync(wurzel)).toEqual(['a.md']);
  });
});

describe('Sperr-Datei nicht anlegbar (Plan 5)', () => {
  it('ohne Sperre weiter, mit Vergleich und einer Warnung je Ordner', async () => {
    oeffnenScheitertMit('ENOSPC');
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    setzeSperrFassung(GRIFF_FASSUNG);
    const a = datei('a.md', 'alt');
    const ergebnis = await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    expect(ergebnis.ok).toBe(true);
    expect(lies(a)).toBe('neu');
    const abgewiesen = await inDerReihe(a, () =>
      ersetzeVerglichen(a, 'x', { erwartet: 'veraltet' }),
    );
    expect(abgewiesen).toEqual({ ok: false, reason: 'conflict' });
    expect(lies(a)).toBe('neu');
    expect(warnung).toHaveBeenCalledTimes(1);
    expect(warnung.mock.calls[0]).toContain(wurzel);
    expect(warnung.mock.calls[0]).toContain('ENOSPC');
  });

  it('ein fehlender Ordner führt nicht zu «belegt»', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ziel = path.join(wurzel, 'fehlt', 'x.md');
    const ergebnis = await GRIFF_FASSUNG.nimmSperren([ziel], { wartezeitMs: 0 });
    expect(ergebnis.ok).toBe(true);
    ergebnis.freigeben();
  });

  // Runde 3 des Sicherheits-Reviews, Hinweis 2: An der Stelle der Sperr-Datei
  // steht etwas, das keine gewöhnliche Datei ist. Es wird nicht geöffnet.
  it('steht an der Stelle ein Ordner, ohne Sperre weiter und ohne Öffnen', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const versuche = beobachteOeffnen();
    setzeSperrFassung(GRIFF_FASSUNG);
    const a = datei('a.md', 'alt');
    fs.mkdirSync(sperrPfadFuer(a));
    const ergebnis = await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    expect(ergebnis.ok).toBe(true);
    expect(lies(a)).toBe('neu');
    expect(versuche).toEqual([]);
    expect(fs.statSync(sperrPfadFuer(a)).isDirectory()).toBe(true);
    expect(warnung.mock.calls[0]).toContain('keine-gewoehnliche-datei');
  });

  it.runIf(WINDOWS)('eine Verknüpfung an der Stelle löscht ihr Ziel nicht', async (ctx) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ziel = datei('wertvoll.txt', 'wertvoll');
    const a = datei('a.md', 'alt');
    try {
      fs.symlinkSync(ziel, sperrPfadFuer(a), 'file');
    } catch (err) {
      // Ohne Recht zum Anlegen von Verknüpfungen lässt sich der Fall nicht
      // nachstellen; den Ordner-Fall darüber deckt dieselbe Prüfung.
      if (err.code === 'EPERM') return ctx.skip();
      throw err;
    }
    const ergebnis = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 0 });
    expect(ergebnis.ok).toBe(true);
    ergebnis.freigeben();
    expect(lies(ziel)).toBe('wertvoll');
    expect(fs.lstatSync(sperrPfadFuer(a)).isSymbolicLink()).toBe(true);
  });

  it('wirft bei ungültigem Aufruf', async () => {
    await expect(GRIFF_FASSUNG.nimmSperren([], { wartezeitMs: 0 })).rejects.toThrow(TypeError);
    await expect(GRIFF_FASSUNG.nimmSperren(['a.md'], {})).rejects.toThrow(/wartezeitMs/);
  });
});

describe.skipIf(!WINDOWS)('Exklusiver Griff unter Windows (AK2 bis AK4)', () => {
  it('Plan 3: _O_TEMPORARY ist 0x40, die Sperr-Datei verschwindet beim Schließen', () => {
    expect(sperre.O_TEMPORARY).toBe(0x40);
    const sp = sperrPfadFuer(datei('a.md', 'a'));
    const fd = fs.openSync(sp, GRIFF_FLAGS);
    try {
      expect(fs.existsSync(sp)).toBe(true);
      expect(() => fs.openSync(sp, 'r')).toThrow(expect.objectContaining({ code: 'EBUSY' }));
    } finally {
      fs.closeSync(fd);
    }
    expect(fs.existsSync(sp)).toBe(false);
  });

  it('AK2: die Sperre umschließt Vergleich und Ersetzen, frei auch nach einem Wurf', async () => {
    setzeSperrFassung(GRIFF_FASSUNG);
    const a = datei('a.md', 'alt');
    const sp = sperrPfadFuer(a);
    const gesehen = {};
    setzeDefinitionsPruefung(() => {
      gesehen.liegt = fs.existsSync(sp);
      try {
        fs.closeSync(fs.openSync(sp, 'r'));
        gesehen.code = 'ok';
      } catch (err) {
        gesehen.code = err.code;
      }
      throw new Error('Prüf-Wurf');
    });
    await expect(
      inDerReihe(a, async () => {
        gesehen.vorher = fs.existsSync(sp);
        return ersetzeVerglichen(a, 'neu', { erwartet: 'alt' });
      }),
    ).rejects.toThrow('Prüf-Wurf');
    expect(gesehen).toEqual({ vorher: false, liegt: true, code: 'EBUSY' });
    expect(fs.existsSync(sp)).toBe(false);
    expect(lies(a)).toBe('alt');

    setzeDefinitionsPruefung(null);
    const ergebnis = await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    expect(ergebnis.ok).toBe(true);
    expect(fs.existsSync(sp)).toBe(false);
    const wieder = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 0 });
    expect(wieder.ok).toBe(true);
    wieder.freigeben();
    wieder.freigeben();
  });

  it('AK3: die zweite Instanz wartet und schreibt nach der Freigabe', async () => {
    setzeSperrFassung(GRIFF_FASSUNG);
    const a = datei('a.md', 'alt');
    const halter = await starteHalter(a);
    const versuche = beobachteOeffnen();
    let fertig = false;
    const schreiben = inDerReihe(a, () => ersetzeVerglichen(a, 'B', { erwartet: 'alt' })).then(
      (e) => {
        fertig = true;
        return e;
      },
    );
    await vi.waitFor(
      // Mit `O_EXCL` antwortet die gehaltene Sperre mit `EEXIST` (4T-003184).
      () => expect(versuche.some((v) => v.code === 'EEXIST')).toBe(true),
      KIND_WARTEN,
    );
    expect(fertig).toBe(false);
    expect(lies(a)).toBe('alt');
    halter.sende({ art: 'freigeben' });
    const ergebnis = await schreiben;
    expect(ergebnis.ok).toBe(true);
    expect(lies(a)).toBe('B');
    expect(versuche.at(-1).code).toBe('ok');
  });

  it('AK3: schreibt die erste Instanz unter der Sperre, meldet die zweite den Zusammenstoß', async () => {
    setzeSperrFassung(GRIFF_FASSUNG);
    const a = datei('a.md', 'alt');
    const halter = await starteHalter(a);
    const versuche = beobachteOeffnen();
    const schreiben = inDerReihe(a, () => ersetzeVerglichen(a, 'B', { erwartet: 'alt' }));
    await vi.waitFor(
      // Mit `O_EXCL` antwortet die gehaltene Sperre mit `EEXIST` (4T-003184).
      () => expect(versuche.some((v) => v.code === 'EEXIST')).toBe(true),
      KIND_WARTEN,
    );
    halter.sende({ art: 'schreiben', inhalt: 'A' });
    await halter.warte('geschrieben');
    halter.sende({ art: 'freigeben' });
    expect(await schreiben).toEqual({ ok: false, reason: 'conflict' });
    expect(lies(a)).toBe('A');
  });

  it('AK4: ein hart beendeter Halter gibt die Sperre sofort frei, nichts bleibt liegen', async () => {
    const a = datei('a.md', 'alt');
    const sp = sperrPfadFuer(a);
    const halter = await starteHalter(a);
    expect(fs.existsSync(sp)).toBe(true);
    halter.kind.kill('SIGKILL');
    await halter.ende;
    await vi.waitFor(() => expect(fs.existsSync(sp)).toBe(false), KIND_WARTEN);
    const ergebnis = await GRIFF_FASSUNG.nimmSperren([a], {
      wartezeitMs: reihe.SPERR_WARTEZEIT_MS,
    });
    expect(ergebnis.ok).toBe(true);
    ergebnis.freigeben();
  });

  it('AK4: eine dauerhaft gehaltene Sperre führt nach der Wartezeit zu «belegt», ohne Schreiben', async () => {
    const WARTEZEIT_MS = 300;
    setzeSperrFassung({
      nimmSperren: (pfade) => GRIFF_FASSUNG.nimmSperren(pfade, { wartezeitMs: WARTEZEIT_MS }),
    });
    const a = datei('a.md', 'alt');
    await starteHalter(a);
    const beginn = performance.now();
    const ergebnis = await inDerReihe(a, () => ersetzeVerglichen(a, 'B', { erwartet: 'alt' }));
    expect(ergebnis).toEqual({ ok: false, reason: 'busy' });
    expect(performance.now() - beginn).toBeGreaterThanOrEqual(WARTEZEIT_MS);
    expect(lies(a)).toBe('alt');
    expect(reihe.MELDUNGS_SCHLUESSEL.busy).toBe('save.writeBusy');
  });

  it('mehrere Pfade in Schlüssel-Ordnung, bei «belegt» sind die schon genommenen frei', async () => {
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    const c = datei('c.md', 'c');
    const halterB = await GRIFF_FASSUNG.nimmSperren([b], { wartezeitMs: 0 });
    const versuche = beobachteOeffnen();
    const belegt = await GRIFF_FASSUNG.nimmSperren([c, a, b], { wartezeitMs: 100 });
    expect(belegt).toEqual({ ok: false, reason: 'busy' });
    const namen = [...new Set(versuche.map((v) => v.name))];
    expect(namen).toEqual(['.a.md.em4me-schreibsperre', '.b.md.em4me-schreibsperre']);
    expect(fs.existsSync(sperrPfadFuer(a))).toBe(false);
    halterB.freigeben();

    versuche.length = 0;
    const alle = await GRIFF_FASSUNG.nimmSperren([c, b, a, c], { wartezeitMs: 0 });
    expect(alle.ok).toBe(true);
    expect(versuche.map((v) => v.name.slice(1, 5))).toEqual(['a.md', 'b.md', 'c.md']);
    alle.freigeben();
    expect(fs.readdirSync(wurzel).sort()).toEqual(['a.md', 'b.md', 'c.md']);
  });

  it('EPERM gilt kurz als «belegt», danach als «nicht anlegbar»', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = datei('a.md', 'a');
    const echt = fs.open;
    let fehlschlaege = 2;
    vi.spyOn(fs, 'open').mockImplementation((...args) => {
      const rueckruf = args.pop();
      if (fehlschlaege > 0) {
        fehlschlaege -= 1;
        const err = new Error('EPERM: geprüft');
        err.code = 'EPERM';
        return process.nextTick(() => rueckruf(err));
      }
      return echt(...args, rueckruf);
    });
    const kurz = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 5000 });
    expect(kurz.ok).toBe(true);
    expect(fs.existsSync(sperrPfadFuer(a))).toBe(true);
    kurz.freigeben();
    expect(warnung).not.toHaveBeenCalled();

    vi.restoreAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    oeffnenScheitertMit('EPERM');
    const dauerhaft = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 5000 });
    expect(dauerhaft.ok).toBe(true);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('Befund 1 des Zweitblicks: EPERM nach langem EBUSY gilt noch als «belegt»', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = datei('a.md', 'a');
    const echt = fs.open;
    const beginn = performance.now();
    let epermGemeldet = false;
    const codes = [];
    vi.spyOn(fs, 'open').mockImplementation((...args) => {
      const rueckruf = args.pop();
      if (!String(args[0]).endsWith(SPERR_MARKE)) return echt(...args, rueckruf);
      // Über die Kulanz hinaus belegt, danach einmal EPERM wie beim Löschen der
      // Sperr-Datei des Halters, danach frei.
      let code = null;
      if (performance.now() - beginn < 3 * sperre.ZUGRIFFS_KULANZ_MS) code = 'EBUSY';
      else if (!epermGemeldet) {
        epermGemeldet = true;
        code = 'EPERM';
      }
      codes.push(code || 'ok');
      if (!code) return echt(...args, rueckruf);
      const err = new Error(`${code}: geprüft`);
      err.code = code;
      return process.nextTick(() => rueckruf(err));
    });
    const genommen = await GRIFF_FASSUNG.nimmSperren([a], { wartezeitMs: 5000 });
    expect(codes).toContain('EPERM');
    expect(codes[codes.length - 1]).toBe('ok');
    expect(genommen.ok).toBe(true);
    expect(fs.existsSync(sperrPfadFuer(a))).toBe(true);
    genommen.freigeben();
    expect(warnung).not.toHaveBeenCalled();
  });

  it('Rot-Probe: ohne exklusiven Griff öffnet die zweite Instanz sofort', async () => {
    // Die Probe gilt den Flags des Moduls: Fehlte dort `O_EXLOCK`, wäre die
    // Fassung «ohne» dieselbe wie die geprüfte (Zweitblick, Hinweis 2). Ohne
    // `O_EXCL` zugleich, sonst entfernte die zweite Instanz die nicht exklusiv
    // gehaltene Sperr-Datei und träfe auf deren Löschen (4T-003184).
    expect(GRIFF_FLAGS & O_EXLOCK).toBe(O_EXLOCK);
    expect(GRIFF_FLAGS & fs.constants.O_EXCL).toBe(fs.constants.O_EXCL);
    const a = datei('a.md', 'alt');
    const halter = await starteHalter(a, 'ohne-exklusiv');
    const ohne = sperre.erzeugeGriffFassung({
      flags: GRIFF_FLAGS & ~O_EXLOCK & ~fs.constants.O_EXCL,
    });
    const zweite = await ohne.nimmSperren([a], { wartezeitMs: 0 });
    // Der Halter hält noch: Zwei Instanzen hielten zugleich, der Schutz fehlt.
    expect(zweite.ok).toBe(true);
    zweite.freigeben();
    halter.sende({ art: 'freigeben' });
    await halter.warte('frei');
  });
});

describe('Eigene Hilfsdateien unsichtbar (Plan 6; AK5, AK8)', () => {
  const HILFSDATEIEN = [
    '.Notiz.md.em4me-schreibsperre',
    '.Notiz.md.em4me-neu-123-4',
    '.Tabelle.mdd.em4me-absicht-1-2',
  ];
  // Gegenprobe nach Auflage 1: Namen des Anwenders, die einer Hilfsdatei nur ähneln.
  const AEHNLICHE = [
    '.notiz.md',
    'Plan.em4me-schreibsperre.md',
    '.Bericht.md.em4me-neu.md',
    '.Notiz.md.em4me-neu-12',
  ];

  function bestand() {
    datei('Notiz.md', '# Notiz\n');
    for (const n of [...HILFSDATEIEN, ...AEHNLICHE]) datei(n, 'x');
  }

  it('die Erkennung greift nur beim vollen Muster', () => {
    for (const n of HILFSDATEIEN) expect(istEigeneHilfsdatei(n)).toBe(true);
    for (const n of [...AEHNLICHE, 'Notiz.md', '.em4me-schreibsperre', '', undefined]) {
      expect(istEigeneHilfsdatei(n)).toBe(false);
    }
  });

  it('die Bereichs-Beobachtung übergeht Hilfsdateien und sieht ähnliche Namen', () => {
    const regel = baueIgnorierRegel({ rootPath: wurzel, sperrOrdner: '.area-locks' }, () => false);
    for (const n of HILFSDATEIEN) expect(regel(path.join(wurzel, 'unter', n))).toBe(true);
    for (const n of AEHNLICHE) expect(regel(path.join(wurzel, 'unter', n))).toBe(false);
  });

  it('der Index-Aufbau übergeht Hilfsdateien und nimmt ähnliche Namen auf', async () => {
    bestand();
    const ergebnis = await collectMarkdownFiles(wurzel, true);
    const namen = [...ergebnis.files, ...ergebnis.assets].map((p) => path.basename(p)).sort();
    expect(namen).toEqual(['Notiz.md', ...AEHNLICHE].sort());
  });

  it('die Bereichs-Statistik zählt Hilfsdateien nicht und ähnliche Namen mit', async () => {
    bestand();
    const ergebnis = await scanArea(wurzel, { mitMarkdown: true });
    expect(ergebnis.markdown.anzahl).toBe(4);
    expect(ergebnis.sonstige.anzahl).toBe(1);
    expect(ergebnis.mdd.anzahl).toBe(0);
  });

  it('die Aufräum-Routine lässt eine Sperr-Datei liegen', async () => {
    bestand();
    // Die Routine misst das Alter gegen ihre eigene Uhrzeit; eine gerade
    // geschriebene Datei kann eine Spur jünger als «jetzt» sein. Eine Stunde
    // zurückdatiert sind alle Dateien sicher alt genug.
    const vorEinerStunde = new Date(Date.now() - 3600 * 1000);
    for (const n of fs.readdirSync(wurzel)) {
      fs.utimesSync(path.join(wurzel, n), vorEinerStunde, vorEinerStunde);
    }
    const ergebnis = await atomicWrite.raeumeSchattenkopien(wurzel, {
      ohneDrossel: true,
      mindestalterMs: 0,
    });
    expect(ergebnis.entfernt.map((p) => path.basename(p))).toEqual(['.Notiz.md.em4me-neu-123-4']);
    expect(fs.existsSync(path.join(wurzel, '.Notiz.md.em4me-schreibsperre'))).toBe(true);
    expect(fs.existsSync(path.join(wurzel, '.Notiz.md.em4me-neu-12'))).toBe(true);
  });
});
