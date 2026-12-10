// 4T-003055 (Bündel 3E-000463): Private Kommentare in einer Tafel-Datei.
//
// Was in einem `%%`-Kommentar steht, bildet keine Tafel-Struktur: Eine
// Überschrift-Zeile im Kommentar ist keine Spalte, eine Aufgaben-Zeile keine
// Karte. Ein Kommentar zwischen zwei Spalten gehört als Ganzes zur Spalte davor,
// ein Kommentar, der in einer Karte beginnt, bis zu seinem Ende zur Karte. Der
// Nachweis nach jedem Zug: Jeder Kommentar-Bereich der Quelle steht als
// unveränderter Text im Ergebnis, und die gelesene Struktur ist dieselbe.
import { describe, it, expect } from 'vitest';
import { leseTafel, schreibeTafel } from '../../src/shared/kanban/kanban-core.js';
import {
  verschiebeKarte,
  verschiebeSpalte,
  loescheSpalte,
} from '../../src/shared/kanban/kanban-operationen.js';
import { createRequire } from 'node:module';

// Wie im Programm fragt die Kommentar-Erkennung den Zerleger der Anzeige, ob ein
// Marker in Code steht; ohne ihn gälte in einem Dokument mit Code-Zaun ab dem
// ersten Marker alles als unpaariger Kommentar (Muster kanban-format.test.js).
// Unter vitest ist der direkte Import eine andere Instanz als die, die der
// Tafel-Kern liest; angemeldet und geprüft wird an dieser.
const cjsRequireDatei = createRequire(import.meta.url);
const { findPercentCommentRanges, meldeZerlegerAn } = cjsRequireDatei(
  '../../src/shared/markdown/plugins/comments.js',
);
{
  const kern = cjsRequireDatei('../../src/shared/markdown/markdown.js');
  meldeZerlegerAn(kern.md, kern.mdPortable);
}

const KOPF = ['---', 'kanban-plugin: board', '---', ''];

function tafel(...zeilen) {
  return [...KOPF, ...zeilen].join('\n');
}

function kommentare(text) {
  return findPercentCommentRanges(text).map((b) => text.slice(b.from, b.to));
}

function spalten(text) {
  return leseTafel(text).spalten.map((s) => ({
    titel: s.titel,
    karten: s.karten.map((k) => k.text),
  }));
}

// Jeder Kommentar der Quelle steht unverändert und vollständig im Ergebnis.
function erwarteKommentareGanz(quelle, ergebnis) {
  expect(ergebnis.ok).toBe(true);
  expect(kommentare(ergebnis.text).sort()).toEqual(kommentare(quelle).sort());
}

const ZWISCHEN = tafel(
  '## A',
  '',
  '- [ ] a1',
  '- [ ] a2',
  '',
  '%%',
  'Notiz zwischen A und B,',
  'über mehrere Zeilen.',
  '%%',
  '',
  '## B',
  '',
  '- [ ] b1',
  '',
  '## C',
  '',
  '- [ ] c1',
  '',
);

const MIT_STRUKTUR = tafel(
  '## A',
  '',
  '- [ ] a1',
  '',
  '%%',
  'Entwurf:',
  '## Überschrift im Kommentar',
  '- [ ] Aufgabe im Kommentar',
  '**Erledigt**',
  '%%',
  '',
  '## B',
  '',
  '- [ ] b1',
  '',
);

const IN_KARTE = tafel(
  '## A',
  '',
  '- [ ] a1 %%Kommentar beginnt in der Karte',
  'und läuft ohne Einzug weiter%%',
  '',
  '## B',
  '',
  '- [ ] b1',
  '',
);

describe('Tafel: mehrzeiliger privater Kommentar zwischen Spalten (AK1)', () => {
  it('bleibt beim Verschieben jeder Spalte zusammenhängend und bei der Spalte davor', () => {
    for (const [spalte, position] of [
      [0, 3],
      [1, 0],
      [2, 1],
    ]) {
      const erg = verschiebeSpalte(ZWISCHEN, { spalte, position });
      erwarteKommentareGanz(ZWISCHEN, erg);
      const zeilen = erg.text.split('\n');
      const kopfA = zeilen.indexOf('## A');
      const kommentar = zeilen.indexOf('Notiz zwischen A und B,');
      const naechsterKopf = zeilen.findIndex((z, i) => i > kopfA && z.startsWith('## '));
      expect(kommentar).toBeGreaterThan(kopfA);
      if (naechsterKopf !== -1) expect(kommentar).toBeLessThan(naechsterKopf);
    }
  });

  it('bleibt beim Verschieben von Karten über ihn hinweg zusammenhängend', () => {
    for (const angaben of [
      { spalte: 0, karte: 1, zielSpalte: 1 },
      { spalte: 1, karte: 0, zielSpalte: 0 },
      { spalte: 2, karte: 0, zielSpalte: 0, position: 0 },
    ]) {
      erwarteKommentareGanz(ZWISCHEN, verschiebeKarte(ZWISCHEN, angaben));
    }
  });

  it('wird mit der Spalte davor gelöscht, wie jeder andere Text ihres Abschnitts', () => {
    const erg = loescheSpalte(ZWISCHEN, { spalte: 0 });
    expect(erg.ok).toBe(true);
    expect(kommentare(erg.text)).toEqual([]);
    expect(spalten(erg.text).map((s) => s.titel)).toEqual(['B', 'C']);
  });
});

describe('Tafel: Struktur-Zeilen in einem Kommentar (AK2)', () => {
  it('eine Überschrift-Zeile im Kommentar bildet keine Spalte, eine Aufgaben-Zeile keine Karte', () => {
    expect(spalten(MIT_STRUKTUR)).toEqual([
      { titel: 'A', karten: ['a1'] },
      { titel: 'B', karten: ['b1'] },
    ]);
  });

  it('der Kommentar bleibt beim Verschieben der Spalten zusammenhängend', () => {
    for (const [spalte, position] of [
      [0, 2],
      [1, 0],
    ]) {
      const erg = verschiebeSpalte(MIT_STRUKTUR, { spalte, position });
      erwarteKommentareGanz(MIT_STRUKTUR, erg);
      expect(spalten(erg.text).map((s) => s.titel)).toEqual(['B', 'A']);
    }
  });

  it('eine fette Zeile im Kommentar unter der Überschrift ist kein Erledigt-Kennzeichen', () => {
    const text = tafel('## A %%', '**Erledigt**', '%%', '', '- [ ] a1', '');
    const [spalte] = leseTafel(text).spalten;
    expect(spalte.erledigt).toBe(false);
    expect(spalte.karten.map((k) => k.text)).toEqual(['a1']);
  });

  it('eine Archiv-Trennlinie im Kommentar beginnt kein Archiv', () => {
    const text = tafel('## A', '', '- [ ] a1', '', '%%', '***', '## Archiv', '%%', '', '## B', '');
    const model = leseTafel(text);
    expect(model.archiv).toBe(null);
    expect(model.spalten.map((s) => s.titel)).toEqual(['A', 'B']);
  });
});

describe('Tafel: Kommentar, der in einer Karte beginnt', () => {
  it('gehört bis zu seinem Ende zur Karte und wandert mit ihr', () => {
    const [a] = leseTafel(IN_KARTE).spalten;
    expect(a.karten).toHaveLength(1);
    expect(a.karten[0].letzteZeile).toBe(a.karten[0].zeile + 1);
    expect(a.karten[0].folgeZeilen).toEqual([]);
    erwarteKommentareGanz(
      IN_KARTE,
      verschiebeKarte(IN_KARTE, { spalte: 0, karte: 0, zielSpalte: 1 }),
    );
  });

  it('eine ans Ende der Spalte gezogene Karte landet hinter dem Kommentar', () => {
    const erg = verschiebeKarte(IN_KARTE, { spalte: 1, karte: 0, zielSpalte: 0 });
    erwarteKommentareGanz(IN_KARTE, erg);
    expect(spalten(erg.text)[0].karten).toEqual(['a1 %%Kommentar beginnt in der Karte', 'b1']);
    expect(kommentare(erg.text).some((k) => k.includes('b1'))).toBe(false);
  });
});

describe('Tafel: Lesen und Zurückschreiben mit Kommentaren (AK3)', () => {
  it('ein unverändertes Modell ist byte-gleich, auch mit CRLF', () => {
    for (const text of [ZWISCHEN, MIT_STRUKTUR, IN_KARTE]) {
      expect(schreibeTafel(leseTafel(text))).toBe(text);
      const crlf = text.replace(/\n/g, '\r\n');
      expect(schreibeTafel(leseTafel(crlf))).toBe(crlf);
    }
  });

  it('ein unpaariger Marker verschluckt keine Spalten', () => {
    const text = tafel('## A', '', '- [ ] a1 %% vergessen', '', '## B', '', '- [ ] b1', '');
    expect(spalten(text)).toEqual([
      { titel: 'A', karten: ['a1 %% vergessen'] },
      { titel: 'B', karten: ['b1'] },
    ]);
  });

  it('der Einstellungs-Block am Dateiende bleibt nach einem Spalten-Zug erhalten', () => {
    const block = ['%% kanban:settings', '```', '{"kanban-plugin":"board"}', '```', '%%'];
    const text = [MIT_STRUKTUR.replace(/\n$/, ''), '', ...block, ''].join('\n');
    const erg = verschiebeSpalte(text, { spalte: 1, position: 0 });
    expect(erg.ok).toBe(true);
    expect(erg.text.endsWith(['', ...block, ''].join('\n'))).toBe(true);
    expect(leseTafel(erg.text).einstellungen.jsonZeile).not.toBe(null);
  });
});
