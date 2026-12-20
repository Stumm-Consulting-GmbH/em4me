// 4T-002669 (Epic 3E-000494, Datei-Größen-Budget): Schnitt aus
// perspective-query-eval.test.js, damit die Ursprungs-Datei ihr Budget hält.
// Hier liegt die Datums-Rechnung über eine Zeitumstellung: reine Daten rechnen
// in Kalendertagen, echte Zeitpunkte in Millisekunden. Der Helfer-Kopf (NOW,
// DAY, ctxFor, exprOf) ist nach etablierter Konvention je Datei dupliziert
// (Vorbild perspective-query-eval-scopes.test.js).
import { afterEach, describe, it, expect } from 'vitest';
import { parseQuery } from '../../src/shared/query/perspective-query.js';
import { evaluateExpression } from '../../src/shared/query/perspective-query-eval.js';
import {
  formatValue,
  istReinesDatum,
  kalenderTageDifferenzMs,
  kalenderTageAddieren,
} from '../../src/shared/query/query-format.js';

const DAY = 24 * 60 * 60 * 1000;
// Fester Bezugszeitpunkt (lokal 2026-07-08 12:00) wie in der Ursprungs-Datei.
const NOW = new Date(2026, 6, 8, 12, 0, 0).getTime();

// Synthetischer Datei-Kontext; Teile über `over` überschreibbar.
function ctxFor(over = {}) {
  return {
    props: over.props || {},
    file: {
      name: 'Alpha',
      folder: 'Projekte/Aktiv',
      path: 'Projekte/Aktiv/Alpha.md',
      ext: 'md',
      absPath: 'C:/Wurzel/Projekte/Aktiv/Alpha.md',
      size: 1234,
      ctimeMs: NOW - 30 * DAY,
      mtimeMs: NOW - 3 * DAY,
      tags: [],
      aliases: [],
      inlinks: [],
      outlinks: [],
      ...(over.file || {}),
    },
    now: NOW,
    root: 'C:/Wurzel',
  };
}

// Einzelner Wert-Ausdruck (Ausdrucks-Modus des Parsers).
function exprOf(source) {
  const r = parseQuery(source, { expression: true });
  if (!r.ok) throw new Error(`unerwarteter Parse-Fehler: ${r.error.code}`);
  return r.ast;
}

// 4T-002669 (Epic 3E-000494): Datums-Rechnung über eine Zeitumstellung. Zwei
// reine Daten (lokale Mitternacht) rechnen in Kalendertagen, damit die
// Differenz keinen Stunden-Rest trägt und «Start + (Ende − Start) = Ende» über
// die Umstellung hält. Echte Zeitpunkte rechnen weiter die verstrichene Zeit in
// Millisekunden. Jeder Fall setzt seine Zeitzone fest (Vorbild
// workflow-schedule.test.js), weil der Fehler nur in einer Zone mit
// Zeitumstellung sichtbar wird.
describe('perspective-query-eval — Datums-Rechnung über eine Zeitumstellung (4T-002669)', () => {
  const tzVorher = process.env.TZ;
  afterEach(() => {
    if (tzVorher === undefined) delete process.env.TZ;
    else process.env.TZ = tzVorher;
  });

  // Anzeige-Form eines Ausdrucks unter der genannten Zeitzone.
  const anzeige = (quelle, tz = 'Europe/Zurich', over = {}) => {
    process.env.TZ = tz;
    return formatValue(evaluateExpression(exprOf(quelle), ctxFor(over)));
  };

  it('Fall 1: Differenz über die Umstellung im März ergibt 518 Tage ohne Stunden-Rest', () => {
    expect(anzeige('date(2026-11-12) - date(2025-06-12)')).toBe('518d');
  });

  it('Fall 2: Differenz über die Umstellung im Oktober ergibt 212 Tage ohne Stunden-Rest', () => {
    expect(anzeige('date(2026-06-12) - date(2025-11-12)')).toBe('212d');
  });

  it('Fall 3: rückwärts gerichtete Differenz ist exakt negativ', () => {
    expect(anzeige('date(2025-06-12) - date(2026-11-12)')).toBe('-518d');
  });

  it('Fall 4: reines Datum plus ganze Tage bleibt ein reines Datum', () => {
    expect(anzeige('date(2025-03-01) + dur(60 d)')).toBe('2025-04-30');
    // Gegenrichtung und vertauschte Operanden über denselben Kalender-Weg.
    expect(anzeige('dur(60 d) + date(2025-03-01)')).toBe('2025-04-30');
    expect(anzeige('date(2025-04-30) - dur(60 d)')).toBe('2025-03-01');
  });

  it('Fall 5: Start + (Ende − Start) = Ende hält über die Umstellung', () => {
    expect(anzeige('date(2026-11-12) - (date(2026-11-12) - date(2025-06-12))')).toBe('2025-06-12');
    expect(anzeige('date(2025-06-12) + (date(2026-11-12) - date(2025-06-12))')).toBe('2026-11-12');
  });

  it('Fall 6: zwei echte Zeitpunkte über die Umstellung behalten die verstrichene Zeit', () => {
    expect(anzeige('date(2026-03-29 01:00) - date(2026-03-28 23:00)')).toBe('2h');
  });

  it('Fall 7: Zeitpunkt minus reines Datum bleibt die echte Spanne', () => {
    expect(anzeige('date(2026-03-29 04:00) - date(2026-03-29)')).toBe('3h');
    // Umgekehrte Reihenfolge, über die Umstellung hinweg: echte Spanne.
    expect(anzeige('date(2026-03-29) - date(2026-03-28 12:00)')).toBe('12h');
  });

  it('Fall 8: Zone mit ausfallender Mitternacht (Havanna) ergibt einen ganzen Tag', () => {
    expect(anzeige('date(2026-03-09) - date(2026-03-08)', 'America/Havana')).toBe('1d');
  });

  it('Dauer mit Tagesbruchteil rechnet vollständig in Millisekunden', () => {
    // 36 Stunden echte Zeit ab Mitternacht über die Umstellung: 13:00 Sommerzeit.
    expect(anzeige('date(2026-03-28) + dur(36 h)')).toBe('2026-03-29 13:00:00');
  });

  it('Festhalte-Fall dur(1 month): 30 Kalendertage, nicht derselbe Tag im Folgemonat', () => {
    expect(anzeige('dur(1 month)')).toBe('30d');
    expect(anzeige('date(2026-03-15) + dur(1 month)')).toBe('2026-04-14');
    expect(anzeige('date(2026-01-31) + dur(1 month)')).toBe('2026-03-02');
  });

  it('Festhalte-Fall der bekannten Grenze: ganze Tage echter Spanne führen zur Mitternacht', () => {
    // Echte Spanne 48 h über die Umstellung; die Rück-Addition an ein reines
    // Datum nimmt den Kalender-Weg und landet auf Mitternacht statt 01:00.
    expect(anzeige('date(2026-03-30 01:00) - date(2026-03-28)')).toBe('2d');
    expect(anzeige('date(2026-03-28) + (date(2026-03-30 01:00) - date(2026-03-28))')).toBe(
      '2026-03-30',
    );
  });

  it('days() liefert dieselbe Zahl wie vorher', () => {
    process.env.TZ = 'Europe/Zurich';
    const tage = (s) => evaluateExpression(exprOf(s), ctxFor());
    expect(tage('days(date(2026-11-12) - date(2025-06-12))')).toBe(518);
    expect(tage('days(date(2026-06-12) - date(2025-11-12))')).toBe(212);
  });

  it('Abfrage-Feld file.day rechnet als reines Datum', () => {
    expect(
      anzeige('file.day - date(2025-11-12)', 'Europe/Zurich', {
        file: { name: '2026-06-12' },
      }),
    ).toBe('212d');
  });

  it('Hilfsfunktionen: rein, Kalender-Differenz und Kalender-Addition', () => {
    process.env.TZ = 'Europe/Zurich';
    const tag = 24 * 60 * 60 * 1000;
    const mitternacht = new Date(2026, 2, 28).getTime();
    expect(istReinesDatum(mitternacht)).toBe(true);
    expect(istReinesDatum(new Date(2026, 2, 28, 1).getTime())).toBe(false);
    expect(istReinesDatum(NaN)).toBe(false);
    expect(kalenderTageDifferenzMs(new Date(2026, 2, 30).getTime(), mitternacht)).toBe(2 * tag);
    expect(kalenderTageAddieren(mitternacht, 2)).toBe(new Date(2026, 2, 30).getTime());
    expect(kalenderTageAddieren(mitternacht, -2)).toBe(new Date(2026, 2, 26).getTime());
    // Doppelte Mitternacht bei Rückstellung um 00:00 (Havanna, 2026-11-01):
    // nur das erste Auftreten gilt als rein.
    process.env.TZ = 'America/Havana';
    const erste = new Date(2026, 10, 1).getTime();
    expect(istReinesDatum(erste)).toBe(true);
    expect(istReinesDatum(erste + 60 * 60 * 1000)).toBe(false);
  });
});
