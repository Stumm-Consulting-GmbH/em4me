// 4T-003529: Prüffälle der Warte-Hilfe (test/unit/index-warte-helfer.js). Sie
// halten fest, dass die Hilfe auf den Zustand wartet statt auf eine Zahl von
// Versuchen, und dass ein ausbleibender Aufbau rot bleibt und seinen letzten
// Stand nennt.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { INDEX_WARTE_ZEITLIMIT, PROZESS_ZEITLIMIT } from '../zeitlimits.js';
import { bisIndexSteht } from './index-warte-helfer.js';

const BAUT = { status: 'indexing' };

function nachVersuchen(zahl, ende) {
  let n = 0;
  const frage = () => (++n >= zahl ? ende : BAUT);
  return { frage, versuche: () => n };
}

// Gestellte Uhr: Die Zeit läuft nur mit den Pausen der Hilfe, unabhängig von der
// Last des Rechners und der Auflösung seiner Zeitgeber.
async function mitGestellterUhr(aufruf, grenze = INDEX_WARTE_ZEITLIMIT) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const ergebnis = aufruf().then(
    (wert) => ({ wert }),
    (fehler) => ({ fehler }),
  );
  await vi.advanceTimersByTimeAsync(2 * grenze);
  return ergebnis;
}

describe('Warten auf den Index-Aufbau', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('steht der Index schon, wird nicht erneut gefragt', async () => {
    const f = nachVersuchen(1, BAUT);
    const fertig = { status: 'ready' };
    expect(await bisIndexSteht(fertig, f.frage)).toBe(fertig);
    expect(f.versuche()).toBe(0);
  });

  it.each(['ready', 'oversized', 'error'])('endet mit dem Endzustand «%s»', async (status) => {
    const f = nachVersuchen(3, { status });
    expect(await bisIndexSteht(BAUT, f.frage)).toEqual({ status });
    expect(f.versuche()).toBe(3);
  });

  it('hält einen Aufbau aus, der länger dauert als 500 Versuche zu 10 ms', async () => {
    const f = nachVersuchen(800, { status: 'ready' });
    const { wert } = await mitGestellterUhr(() => bisIndexSteht(BAUT, f.frage));
    expect(wert).toEqual({ status: 'ready' });
    expect(f.versuche()).toBe(800);
  });

  it('ohne eigene Angabe endet das Warten nach vier Fünfteln der Zeitgrenze des Falls', async () => {
    const { fehler } = await mitGestellterUhr(() => bisIndexSteht(BAUT, () => BAUT));
    const [, ms] = /Der Index steht nach (\d+) ms/.exec(fehler.message);
    expect(Number(ms)).toBeGreaterThanOrEqual(INDEX_WARTE_ZEITLIMIT * 0.8);
    expect(Number(ms)).toBeLessThan(INDEX_WARTE_ZEITLIMIT * 0.8 + 50);
  });

  it(
    'die Obergrenze folgt der eigenen Zeitgrenze eines Falls',
    async () => {
      const { fehler } = await mitGestellterUhr(
        () => bisIndexSteht(BAUT, () => BAUT),
        PROZESS_ZEITLIMIT,
      );
      const [, ms] = /Der Index steht nach (\d+) ms/.exec(fehler.message);
      expect(Number(ms)).toBeGreaterThanOrEqual(PROZESS_ZEITLIMIT * 0.8);
      expect(Number(ms)).toBeLessThan(PROZESS_ZEITLIMIT * 0.8 + 50);
    },
    PROZESS_ZEITLIMIT,
  );

  it('bleibt der Aufbau aus, wirft sie und nennt den letzten Stand', async () => {
    const frage = () => ({ status: 'indexing', meta: { wurzel: 'C:/Probe' } });
    await expect(bisIndexSteht(BAUT, frage, { frist: 60 })).rejects.toThrow(
      /Der Index steht nach \d+ ms und \d+ Anfragen noch nicht\. Letzter Stand: .*C:\/Probe/,
    );
  });

  it('eine eigene Bedingung ersetzt die Vorgabe', async () => {
    const baut = (a) => a.resultSet.state.status === 'indexing';
    const huelle = (status) => ({ resultSet: { state: { status } } });
    const f = nachVersuchen(2, huelle('ready'));
    const frage = () => (f.frage() === BAUT ? huelle('indexing') : huelle('ready'));
    expect(await bisIndexSteht(huelle('indexing'), frage, { baut })).toEqual(huelle('ready'));
  });

  it('die Einbindung hebt die Voreinstellung der Datei an', ({ task }) => {
    expect(task.timeout).toBe(INDEX_WARTE_ZEITLIMIT);
  });
});

// Zwei Fälle, weil das Ende eines Falls nur von einem späteren aus zu sehen ist;
// der zweite läuft nur nach dem ersten.
describe('Warten über das Ende des Falls hinaus', () => {
  let offen = null;
  let anfragen = 0;

  it('ein Fall endet, während die Hilfe noch wartet', () => {
    offen = bisIndexSteht(BAUT, () => {
      anfragen++;
      return BAUT;
    }).catch((fehler) => fehler);
    expect(offen).toBeInstanceOf(Promise);
  });

  it('danach fragt sie nicht weiter und nennt den Grund', async () => {
    expect(offen, 'läuft nur nach dem Fall davor').not.toBeNull();
    const fehler = await offen;
    expect(fehler.message).toContain('(Fall schon beendet)');
    expect(anfragen).toBe(0);
  });
});

// Mehr als die Vorgabe des Prüf-Rahmens von 10 s bleibt auch der Vorbereitung;
// sonst endete ein Hänger dort ohne den letzten Stand. Gemessen an der
// Einstellung selbst, weil ein echter Hänger den Lauf 12 s kostete. Die Lesung
// ist eine interne des Prüf-Rahmens (Vitest 4.1.8), kein öffentlicher Zugang:
// Kippt der Fall nach einem Versions-Sprung, zuerst hier nachsehen.
describe('Warten in einer Vorbereitung', () => {
  it('die Einbindung hebt auch deren Voreinstellung an', () => {
    expect(globalThis.__vitest_worker__.config.hookTimeout).toBe(INDEX_WARTE_ZEITLIMIT);
  });
});
