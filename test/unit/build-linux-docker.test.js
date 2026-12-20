// 4T-003215 (Bündel 3E-000494, Anforderung 4S-000783 AK10): Der Linux-Bau im
// Container stempelt den Dateinamen in der Ortszeit des Rechners. Bis dahin lief
// der Container in UTC und stempelte im Winter eine Stunde früher als ein
// Windows-Bau zur selben Zeit. Geprüft wird allein der zusammengesetzte Aufruf
// und der Abbruch ohne Zeitzone; Docker wird dabei nie aufgerufen.
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { zeitzoneDesRechners, dockerAufruf, main } = require('../../scripts/build-linux-docker.js');

describe('4T-003215: Zeitzone des Rechners im Linux-Bau', () => {
  it('liest den Namen der Zeitzone aus der Auskunft des Rechners', () => {
    expect(zeitzoneDesRechners(() => 'Europe/Zurich')).toBe('Europe/Zurich');
    expect(zeitzoneDesRechners(() => 'America/Argentina/Buenos_Aires')).toBe(
      'America/Argentina/Buenos_Aires',
    );
    expect(zeitzoneDesRechners(() => 'Etc/GMT+5')).toBe('Etc/GMT+5');
    expect(zeitzoneDesRechners(() => 'UTC')).toBe('UTC');
    // Ohne Argument fragt die Funktion den Rechner selbst.
    expect(zeitzoneDesRechners()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  // (e) Der Aufruf gibt dem Container die Zeitzone als Umgebungs-Variable mit.
  it('(e) der docker-run-Aufruf trägt -e TZ=<Zeitzone>', () => {
    const aufruf = dockerAufruf({
      root: '/repo/0012_EM4me_B',
      ziele: [],
      zeitzone: 'Europe/Zurich',
    });
    expect(aufruf.startsWith('docker run --rm ')).toBe(true);
    expect(aufruf).toContain(' -e TZ=Europe/Zurich ');
    // Die Variable steht vor dem Abbild, sonst ginge sie als Kommando in den Container.
    expect(aufruf.indexOf('-e TZ=')).toBeLessThan(aufruf.indexOf('electronuserland/builder'));
    // Ohne Ziel-Argumente entstehen die konfigurierten Linux-Ziele.
    expect(aufruf).toContain('node scripts/build-app.js --linux');
  });

  // (f) Ohne Zeitzonen-Namen bricht der Bau mit Begründung ab, statt in UTC zu stempeln.
  it('(f) ohne Zeitzonen-Namen bricht der Bau ab, ohne Docker zu starten', () => {
    for (const auskunft of [
      () => undefined,
      () => '',
      () => 'Etc/Unknown',
      () => 'Europe/Zurich; rm -rf /',
      () => {
        throw new Error('keine Auskunft');
      },
    ]) {
      expect(zeitzoneDesRechners(auskunft)).toBe(null);
    }
    expect(() => dockerAufruf({ root: '/repo', ziele: [], zeitzone: null })).toThrow(/Zeitzone/);

    // Schutz wie unten: main nur mit einspritzbarem Aufruf starten.
    expect(typeof dockerAufruf).toBe('function');
    const exec = vi.fn();
    const fehler = vi.fn();
    const beenden = vi.fn();
    main({ zeitzoneAuskunft: () => undefined, exec, fehler, beenden, argumente: [] });
    expect(beenden).toHaveBeenCalledWith(1);
    expect(exec).not.toHaveBeenCalled();
    expect(fehler.mock.calls.map(([m]) => m).join('\n')).toMatch(/ABBRUCH.*Zeitzone/);
  });

  it('übergibt mit Zeitzone genau den zusammengesetzten Aufruf', () => {
    // Schutz: Nur eine Fassung mit einspritzbarem Aufruf wird gestartet; eine
    // ältere Fassung riefe Docker selbst auf.
    expect(typeof dockerAufruf).toBe('function');
    const exec = vi.fn();
    const beenden = vi.fn();
    main({
      zeitzoneAuskunft: () => 'Europe/Zurich',
      exec,
      fehler: vi.fn(),
      beenden,
      argumente: ['--linux', 'dir'],
    });
    expect(beenden).not.toHaveBeenCalled();
    expect(exec).toHaveBeenCalledTimes(2);
    expect(exec.mock.calls[0][0]).toBe('docker --version');
    const aufruf = exec.mock.calls[1][0];
    expect(aufruf).toContain(' -e TZ=Europe/Zurich ');
    expect(aufruf).toContain('node scripts/build-app.js --linux dir');
  });
});
