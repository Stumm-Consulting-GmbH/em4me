// 4T-002634 (Epic 3E-000268, Entscheidung S16): Auskunft des
// Listentrennzeichens aus dem Betriebssystem.
//
// Gemessen wird über einen eingeschobenen Aufruf-Kanal; die Plattform steht
// dafür fest auf Windows, damit die Fälle auf jeder Plattform denselben Weg
// messen (Muster netz-pfade.test.js). Der echte Aufruf läuft nur unter
// Windows und prüft dort allein die Form der Antwort, weil die Region des
// Rechners nicht festliegt.
import { describe, it, expect, afterEach, vi } from 'vitest';
// Statisch eingebunden, damit die Prüfdatei am Modul-Graphen hängt und im
// Ausschnitt der Klasse des Haupt-Prozesses läuft (Muster netz-pfade.test.js).
import {
  leseListentrennzeichen,
  _setAufrufKanalFuerTest,
  _setPlattformFuerTest,
} from '../../src/main/app/list-separator.js';

afterEach(() => {
  _setAufrufKanalFuerTest(undefined);
  _setPlattformFuerTest(undefined);
  vi.restoreAllMocks();
});

function mitKanal(kanal) {
  _setPlattformFuerTest('win32');
  _setAufrufKanalFuerTest(kanal);
}

describe('Listentrennzeichen: Auskunft über den Aufruf-Kanal (S16)', () => {
  it('liefert das Semikolon', () => {
    mitKanal(() => ';');
    expect(leseListentrennzeichen()).toBe(';');
  });

  it('liefert das Komma und entfernt umgebende Leerzeichen', () => {
    mitKanal(() => ' , ');
    expect(leseListentrennzeichen()).toBe(',');
  });

  it('merkt das Ergebnis und fragt nur einmal', () => {
    const kanal = vi.fn(() => ';');
    mitKanal(kanal);
    leseListentrennzeichen();
    expect(leseListentrennzeichen()).toBe(';');
    expect(kanal).toHaveBeenCalledTimes(1);
  });

  it('warnt und liefert null bei leerer Antwort', () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mitKanal(() => '');
    expect(leseListentrennzeichen()).toBeNull();
    expect(warnung).toHaveBeenCalledTimes(1);
  });

  it('warnt und liefert null bei zwei Zeichen', () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mitKanal(() => ';;');
    expect(leseListentrennzeichen()).toBeNull();
    expect(warnung).toHaveBeenCalledTimes(1);
  });

  it('warnt und liefert null, wenn der Kanal wirft', () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mitKanal(() => {
      throw new Error('Aufruf gescheitert');
    });
    expect(leseListentrennzeichen()).toBeNull();
    expect(warnung).toHaveBeenCalledTimes(1);
  });

  it('fragt auf anderen Plattformen nicht und liefert null', () => {
    const kanal = vi.fn(() => ';');
    _setAufrufKanalFuerTest(kanal);
    _setPlattformFuerTest('linux');
    expect(leseListentrennzeichen()).toBeNull();
    expect(kanal).not.toHaveBeenCalled();
  });
});

describe.runIf(process.platform === 'win32')(
  'Listentrennzeichen: echter Aufruf unter Windows',
  () => {
    it('liefert ein einzelnes Zeichen oder null', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const wert = leseListentrennzeichen();
      expect(wert === null || (typeof wert === 'string' && wert.length === 1)).toBe(true);
    });
  },
);
