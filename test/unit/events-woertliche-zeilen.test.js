// 4T-003353 (Story 4S-000372, AK13): Leser und Schreiber des Ereignis-Blocks
// halten jede Zeile, die weder Eintrag noch gültige Steuer-Zeile ist, wörtlich
// an ihrem Platz. Der Bedienweg dazu steht in
// renderer/ereignisse-verborgener-eintrag.test.js.
import { describe, it, expect } from 'vitest';
import {
  parsePerspectiveEvents,
  serializePerspectiveEvents,
} from '../../src/shared/events/events-fence.js';

// 4T-003353: Zeilen, die weder Eintrag noch gültige Steuer-Zeile sind, fielen
// beim Schreiben weg; mit ihnen die Marker eines privaten Kommentars.
describe('Ereignis-Block: wörtlich gehaltene Zeilen (4T-003353)', () => {
  const M = '%' + '%';
  const rund = (zeilen, optionen) =>
    serializePerspectiveEvents(parsePerspectiveEvents(zeilen.join('\n'), optionen)).split('\n');

  it('hält eine fremde Zeile vor ihrem Eintrag und am Ende des Blocks', () => {
    const zeilen = [
      'view: table',
      '| 2026-01-05 |   | A |   |   |   |   |   |   |',
      M,
      'freier Text',
      '| 2026-02-01 |   | B |   |   |   |   |   |   |',
      M,
    ];
    const model = parsePerspectiveEvents(zeilen.join('\n'));
    expect(model.entries[0].lead).toBeUndefined();
    expect(model.entries[1].lead).toEqual([M, 'freier Text']);
    expect(model.tail).toEqual([M]);
    // Der Fehler je Zeile bleibt, wie er war.
    expect(model.errors.map((e) => [e.code, e.line])).toEqual([
      ['badLine', 3],
      ['badLine', 4],
      ['badLine', 6],
    ]);
    expect(rund(zeilen)).toEqual(zeilen);
  });

  it('führt die Felder nur, wenn sie etwas tragen', () => {
    const model = parsePerspectiveEvents('| 2026-01-05 | | A |');
    expect('lead' in model.entries[0]).toBe(false);
    expect('tail' in model).toBe(false);
  });

  it('hält auch überzählige Zellen, unbekannte und doppelte Steuer-Zeilen', () => {
    const zeilen = [
      'view: table',
      'view: gantt',
      'farbe: rot',
      'filter: ohne Trenner',
      '| a | b | c | d | e | f | g | h | i | j |',
      '| 2026-01-05 |   | A |   |   |   |   |   |   |',
    ];
    const model = parsePerspectiveEvents(zeilen.join('\n'));
    expect(model.view).toBe('table');
    expect(model.entries[0].lead).toEqual(zeilen.slice(1, 5));
    expect(rund(zeilen)).toEqual(zeilen);
  });

  it('liest eine als wörtlich genannte Steuer-Zeile nicht als Vorgabe', () => {
    const zeilen = [M, 'view: gantt', M, '| 2026-01-05 |   | A |   |   |   |   |   |   |'];
    const offen = parsePerspectiveEvents(zeilen.join('\n'));
    expect(offen.view).toBe('gantt');
    const model = parsePerspectiveEvents(zeilen.join('\n'), { wortgetreu: new Set([1, 2, 3]) });
    expect(model.view).toBeNull();
    expect(model.errors).toEqual([]);
    expect(model.entries[0].lead).toEqual([M, 'view: gantt', M]);
    expect(rund(zeilen, { wortgetreu: new Set([1, 2, 3]) })).toEqual(zeilen);
  });

  // Sicherheits-Review Runde 3: Rückstriche unmittelbar vor dem Marker bleiben
  // beim rohen Lesen und beim Schreiben daraus, wie sie sind. Die
  // Kommentar-Erkennung liest die rohe Zeile; ein verdoppelter Rückstrich
  // machte aus dem maskierten Marker einen echten.
  it('hält Rückstriche vor dem Marker im roh gelesenen Stand wörtlich', () => {
    const zellen = [
      `100\\${M} sicher ${M}intern${M}`,
      `a\\\\${M}x${M} b`,
      `a\\\\\\${M} b ${M}x${M}`,
      `\\${M}${M}x${M}`,
      `ende\\\\ ${M}x${M}`,
      `a\\|b \\${M} c`,
    ];
    const zeilen = zellen.map((zelle) => `| 2026-01-05 |   | ${zelle} |   |   |   |   |   |   |`);
    for (const zeile of zeilen) {
      expect(rund([zeile], { wortgetreu: new Set() })).toEqual([zeile]);
    }
    const model = parsePerspectiveEvents(zeilen[0], { wortgetreu: new Set() });
    expect(model.roh).toBe(true);
    expect(model.entries[0].text).toBe(zellen[0]);
  });

  it('lässt Lesen und Schreiben ohne die Option, wie sie waren', () => {
    const model = parsePerspectiveEvents(`| 2026-01-05 | | a\\\\${M}x${M} b |`);
    expect(model.roh).toBeUndefined();
    expect(model.entries[0].text).toBe(`a\\${M}x${M} b`);
    expect(serializePerspectiveEvents(model)).toContain(`| a\\\\${M}x${M} b |`);
  });

  it('maskiert Rückstrich und Trennstrich auch in den Bezügen', () => {
    const zeile = `| 2026-01-05 |   | A |   |   |   | E1 | E2 ${M}a\\|b${M} | E3\\\\ |`;
    expect(rund([zeile], { wortgetreu: new Set() })).toEqual([zeile]);
    expect(rund([zeile])).toEqual([zeile]);
  });
});
