// 4T-002769 (Epic 3E-000269, Entwurf A2): Unit-Tests der Positiv-Liste, die
// sagt, welche Datei in das Paket einer Datenbank darf. Je Art die
// zugelassenen Endungen, Groß- und Kleinschreibung, die ausdrücklich
// abgewiesenen Endungen, Segmente mit führendem Punkt, unbrauchbare Eingänge
// und die Angabe, ob Änderungsbelege mitreisen. Dazu die Zusage, dass die
// Endungen aus den Quellen des Bereichs kommen und nicht abgeschrieben sind.
import { describe, it, expect } from 'vitest';
import {
  BELEG_ENDUNG,
  ART_MARKDOWN,
  ART_BILD,
  ART_BELEG,
  paketArtVon,
  darfInsPaket,
  paketEndungen,
} from '../../src/shared/database/paket-positivliste.js';
import { MD_EXT_RE } from '../../src/shared/markdown/link-scan.js';
import { BILD_ENDUNGEN } from '../../src/shared/bild-endungen.js';

describe('paketArtVon: zugelassene Arten', () => {
  it.each(['md', 'markdown', 'mdown', 'mkd'])('Markdown-Endung .%s', (endung) => {
    expect(paketArtVon(`Ordner/Datei.${endung}`)).toBe(ART_MARKDOWN);
  });

  it('jede Bild-Endung aus bild-endungen.js ist ein Bild', () => {
    for (const endung of BILD_ENDUNGEN) expect(paketArtVon(`bilder/a.${endung}`)).toBe(ART_BILD);
  });

  it('die Endung der Änderungsbelege ist ein Änderungsbeleg', () => {
    expect(BELEG_ENDUNG).toBe('mddl');
    expect(paketArtVon('Kunden.mddl')).toBe(ART_BELEG);
  });

  it('Groß- und Kleinschreibung der Endung zählt nicht', () => {
    expect(paketArtVon('A.MD')).toBe(ART_MARKDOWN);
    expect(paketArtVon('a/B.Markdown')).toBe(ART_MARKDOWN);
    expect(paketArtVon('c.PNG')).toBe(ART_BILD);
    expect(paketArtVon('d.MDDL')).toBe(ART_BELEG);
  });

  it('die Markdown-Endungen sind die des Index-Scans', () => {
    for (const endung of ['md', 'markdown', 'mdown', 'mkd'])
      expect(MD_EXT_RE.test(`x.${endung}`)).toBe(true);
    expect(MD_EXT_RE.test('x.mdd')).toBe(false);
  });
});

describe('paketArtVon: abgewiesen', () => {
  it.each(['mdd', 'mdda', 'mddb', 'json', 'csv', 'em4db', 'txt', 'js'])(
    'andere Endung .%s ergibt null',
    (endung) => {
      expect(paketArtVon(`Ordner/Datei.${endung}`)).toBeNull();
    },
  );

  it('ohne Endung ergibt null', () => {
    expect(paketArtVon('Ordner/Datei')).toBeNull();
    expect(paketArtVon('md')).toBeNull();
  });

  it('ein Segment mit führendem Punkt ergibt null', () => {
    expect(paketArtVon('.versteckt.md')).toBeNull();
    expect(paketArtVon('.em4me/Kunden.md')).toBeNull();
    expect(paketArtVon('a/.sperre/b.png')).toBeNull();
    expect(paketArtVon('../Kunden.md')).toBeNull();
    expect(paketArtVon('./Kunden.md')).toBeNull();
  });

  it('leere Segmente ergeben null', () => {
    expect(paketArtVon('/Kunden.md')).toBeNull();
    expect(paketArtVon('a//Kunden.md')).toBeNull();
  });

  it.each([[''], [null], [undefined], [42], [{}], [['a.md']]])(
    'unbrauchbarer Eingang %j ergibt null',
    (eingang) => {
      expect(paketArtVon(eingang)).toBeNull();
      expect(darfInsPaket(eingang, { belegeReisenMit: true })).toBe(false);
    },
  );
});

describe('darfInsPaket', () => {
  it('Markdown und Bild dürfen immer', () => {
    expect(darfInsPaket('Kunden.md')).toBe(true);
    expect(darfInsPaket('bilder/logo.svg', { belegeReisenMit: false })).toBe(true);
  });

  it('Änderungsbelege nur mit der Angabe, dass sie mitreisen', () => {
    expect(darfInsPaket('Kunden.mddl')).toBe(false);
    expect(darfInsPaket('Kunden.mddl', {})).toBe(false);
    expect(darfInsPaket('Kunden.mddl', { belegeReisenMit: false })).toBe(false);
    expect(darfInsPaket('Kunden.mddl', { belegeReisenMit: 'ja' })).toBe(false);
    expect(darfInsPaket('Kunden.mddl', { belegeReisenMit: true })).toBe(true);
  });

  it('Begleit- und Betriebs-Dateien dürfen nie, auch nicht mit Änderungsbelegen', () => {
    for (const pfad of ['Kunden.mdd', 'Kunden.mdda', 'Kunden.mddb', 'a.json', '.em4me/x.md'])
      expect(darfInsPaket(pfad, { belegeReisenMit: true })).toBe(false);
  });
});

// Etappe 3: die feste Liste der Endungen, die Prüfung und Schreiben dem
// Archiv-Baustein reichen.
describe('paketEndungen: die feste Liste', () => {
  it('nennt ohne Belege genau die Markdown-Endungen des Index-Scans und die Bild-Endungen', () => {
    const liste = paketEndungen();
    expect([...liste].sort()).toEqual(
      ['.md', '.markdown', '.mdown', '.mkd', ...[...BILD_ENDUNGEN].map((e) => `.${e}`)].sort(),
    );
    expect(paketEndungen({ belegeReisenMit: false })).toEqual(liste);
    expect(paketEndungen({ belegeReisenMit: 'ja' })).toEqual(liste);
    expect(liste).not.toContain('.mddl');
  });

  it('nimmt `.mddl` allein dann auf, wenn die Änderungsbelege mitreisen', () => {
    const mit = paketEndungen({ belegeReisenMit: true });
    expect(mit).toContain('.mddl');
    expect(mit.filter((e) => !paketEndungen().includes(e))).toEqual(['.mddl']);
  });

  it('ist dieselbe Menge, die paketArtVon zulässt', () => {
    for (const endung of paketEndungen({ belegeReisenMit: true })) {
      expect(paketArtVon(`Ordner/Datei${endung}`)).not.toBeNull();
      expect(paketArtVon(`Ordner/Datei${endung.toUpperCase()}`)).not.toBeNull();
    }
    for (const endung of paketEndungen()) {
      const art = paketArtVon(`x${endung}`);
      expect(art === ART_MARKDOWN ? MD_EXT_RE.test(`x${endung}`) : art === ART_BILD).toBe(true);
    }
  });

  it('ist unveränderlich', () => {
    expect(Object.isFrozen(paketEndungen())).toBe(true);
    expect(Object.isFrozen(paketEndungen({ belegeReisenMit: true }))).toBe(true);
  });
});
