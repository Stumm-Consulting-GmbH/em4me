// 4T-002864 (Bündel 3E-000494): Private Kommentare in den Ansichten neben dem
// Dokument, Teil der gemeinsamen Kerne (Story 4S-001261).
//
// Was in einem `%%`-Kommentar steht, bildet in der Mindmap keinen Knoten, und
// der Titel einer Tafel-Spalte zeigt ihn nicht. Die Kommentar-Stücke einer
// Titel-Zeile bleiben beim Umbenennen und beim Setzen der Obergrenze im
// Wortlaut stehen; ein unverändertes Modell ist byte-gleich mit seiner Quelle.
// Ein unpaariger Marker im Titel verbirgt nur den Rest dieser Zeile, die
// Struktur der Tafel bleibt (Entscheidung der Steuerung, Option A).
//
// Schutz-Fälle, die schon vor der Behebung grün sind: «byte-gleich ohne
// Änderung» und «nach einem unpaarigen Marker bleiben die folgenden Spalten und
// Karten vollständig».
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { leseTafel, schreibeTafel } from '../../src/shared/kanban/kanban-core.js';
import { benenneSpalteUm, setzeSpaltenLimit } from '../../src/shared/kanban/kanban-operationen.js';
import { mindmapAusDokument } from '../../src/shared/mindmap-core.js';

// Wie im Programm fragt die Kommentar-Erkennung den Zerleger der Anzeige, ob ein
// Marker in Code steht (Muster kanban-kommentare.test.js). Unter vitest ist der
// direkte Import eine andere Instanz als die, die die Kerne lesen; angemeldet
// wird an dieser.
const cjsRequire = createRequire(import.meta.url);
const kern = cjsRequire('../../src/shared/markdown/markdown.js');
cjsRequire('../../src/shared/markdown/plugins/comments.js').meldeZerlegerAn(
  kern.md,
  kern.mdPortable,
);

// --- Mindmap ---------------------------------------------------------------------

function alleKnoten(wurzel) {
  const out = [];
  const lauf = (k) => {
    out.push(k);
    (k.kinder || []).forEach(lauf);
  };
  if (wurzel) lauf(wurzel);
  return out;
}

const mindmap = (text) => mindmapAusDokument(text, kern.md, { wurzelTitel: 'Datei' }).root;

describe('Mindmap ohne private Kommentare', () => {
  const QUELLE = [
    '---',
    'titel: Probe',
    '---',
    '# Wurzel',
    '',
    '## Erstes',
    '',
    '%%',
    '## Geheim',
    '',
    '- Geheimer Punkt',
    '%%',
    '',
    '## Zweites %%Notiz%%',
    '',
    '- Punkt mit %%Vermerk%% Ende',
    '',
  ].join('\n');

  it('kein Knoten aus einem Kommentar, kein Kommentar im Knoten-Titel', () => {
    const knoten = alleKnoten(mindmap(QUELLE));
    const titel = knoten.map((k) => String(k.titel));
    expect(titel.some((t) => t.includes('Geheim'))).toBe(false);
    expect(titel.some((t) => /Notiz|Vermerk|%%/.test(t))).toBe(false);
    expect(titel).toContain('Erstes');
    expect(titel).toContain('Zweites');
  });

  it('die Quellzeile eines Knotens hinter dem Kommentar zeigt auf die Datei', () => {
    const zeilen = QUELLE.split('\n');
    const zweites = alleKnoten(mindmap(QUELLE)).find((k) => k.titel === 'Zweites');
    expect(zweites).toBeTruthy();
    expect(zweites.zeile).toBe(13);
    expect(zeilen[zweites.zeile]).toBe('## Zweites %%Notiz%%');
  });

  it('Code-Spanne, Zaun und \\%% bleiben, ein unpaariger Marker verbirgt den Rest', () => {
    const quelle = [
      '# Wurzel',
      '',
      '```text',
      '%%',
      '```',
      '',
      '## Mit `%%` Code %%weg%%',
      '',
      '## Prozent \\%% bleibt %%weg%%',
      '',
      '## Offen %% ab hier privat',
      '',
      '## Danach',
      '',
    ].join('\n');
    const titel = alleKnoten(mindmap(quelle)).map((k) => String(k.titel));
    expect(titel.some((t) => t.includes('weg'))).toBe(false);
    expect(titel.some((t) => t.startsWith('Mit') && t.includes('Code'))).toBe(true);
    expect(titel.some((t) => t.startsWith('Prozent') && t.includes('bleibt'))).toBe(true);
    expect(titel).toContain('Offen');
    expect(titel.some((t) => t.includes('privat') || t.includes('Danach'))).toBe(false);
  });
});

// --- Tafel -----------------------------------------------------------------------

const KOPF = ['---', 'kanban-plugin: board', '---', ''];
const tafel = (...zeilen) => [...KOPF, ...zeilen].join('\n');
const zeile = (text, nr) => text.split('\n')[KOPF.length + nr];

describe('Tafel: sichtbarer Spalten-Titel ohne Kommentar', () => {
  it('der Titel zeigt den Kommentar nicht', () => {
    const s = leseTafel(tafel('## Doing %%Notiz%%', '', '- [ ] a')).spalten[0];
    expect(s.titel).toBe('Doing');
    expect(s.titelOhneLimit).toBe('Doing');
    expect(s.limit).toBe(null);
  });

  it('Obergrenze vor dem Kommentar wird gelesen', () => {
    const s = leseTafel(tafel('## Doing (3) %%Notiz%%', '', '- [ ] a')).spalten[0];
    expect(s.limit).toBe(3);
    expect(s.titelOhneLimit).toBe('Doing');
    expect(s.titel).toBe('Doing (3)');
  });

  it('Obergrenze hinter dem Kommentar wird gelesen', () => {
    const s = leseTafel(tafel('## Doing %%Notiz%% (3)', '', '- [ ] a')).spalten[0];
    expect(s.limit).toBe(3);
    expect(s.titelOhneLimit).toBe('Doing');
    expect(s.titel).toBe('Doing (3)');
  });

  it('Code-Spanne und \\%% im Titel bleiben sichtbar', () => {
    const t = tafel('## Mit `%%` Code %%Notiz%%', '', '## Prozent \\%% bleibt %%Notiz%%');
    const [a, b] = leseTafel(t).spalten;
    expect(a.titel).toBe('Mit `%%` Code');
    expect(b.titel).toBe('Prozent \\%% bleibt');
  });

  it('Umbenennen erhält Obergrenze und Kommentar', () => {
    const t = tafel('## Doing (3) %%Notiz%%', '', '- [ ] a');
    const r = benenneSpalteUm(t, { spalte: 0, titel: 'Neu', limitErhalten: true });
    expect(r.ok).toBe(true);
    expect(zeile(r.text, 0)).toBe('## Neu (3) %%Notiz%%');
  });

  it('Umbenennen erhält einen Kommentar zwischen Titel und Obergrenze', () => {
    const t = tafel('## Doing %%Notiz%% (3)', '', '- [ ] a');
    const r = benenneSpalteUm(t, { spalte: 0, titel: 'Neu', limitErhalten: true });
    expect(r.ok).toBe(true);
    const neu = zeile(r.text, 0);
    expect(neu).toContain('%%Notiz%%');
    const s = leseTafel(r.text).spalten[0];
    expect(s.titelOhneLimit).toBe('Neu');
    expect(s.limit).toBe(3);
  });

  it('Obergrenze setzen erhält den Kommentar', () => {
    const t = tafel('## Doing %%Notiz%%', '', '- [ ] a');
    const r = setzeSpaltenLimit(t, { spalte: 0, limit: 5 });
    expect(r.ok).toBe(true);
    expect(zeile(r.text, 0)).toBe('## Doing (5) %%Notiz%%');
  });

  it('Obergrenze entfernen erhält den Kommentar', () => {
    const t = tafel('## Doing (3) %%Notiz%%', '', '- [ ] a');
    const r = setzeSpaltenLimit(t, { spalte: 0, limit: null });
    expect(r.ok).toBe(true);
    expect(zeile(r.text, 0)).toBe('## Doing %%Notiz%%');
    expect(leseTafel(r.text).spalten[0].limit).toBe(null);
  });

  it('Schutz-Fall: ein unverändertes Modell ist byte-gleich', () => {
    for (const t of [
      tafel('## Doing %%Notiz%% (3)', '', '- [ ] a', '', '## B %% offen', '- [ ] b'),
      tafel('## Doing (3) %%Notiz%%\r', '\r', '- [ ] a\r', ''),
    ]) {
      expect(schreibeTafel(leseTafel(t))).toBe(t);
    }
  });
});

describe('Tafel: unpaariger Marker im Spalten-Titel (Option A)', () => {
  const T = tafel(
    '## A',
    '',
    '- [ ] a1',
    '',
    '## B %% offen bis zum Ende',
    '',
    '- [ ] b1',
    '',
    '## C (2)',
    '',
    '- [ ] c1 mit Text',
    '- [ ] c2',
    '',
  );

  it('verborgen wird nur der Rest der Titel-Zeile ab dem Marker', () => {
    const b = leseTafel(T).spalten[1];
    expect(b.titel).toBe('B');
    expect(b.titelOhneLimit).toBe('B');
  });

  it('Schutz-Fall: alle folgenden Spalten und Karten bleiben vollständig', () => {
    // Der Titel von B selbst ist Gegenstand des Falls davor; hier zählt, dass
    // nach ihm nichts verloren geht.
    const model = leseTafel(T);
    expect(model.spalten.map((s) => s.karten.map((k) => k.text))).toEqual([
      ['a1'],
      ['b1'],
      ['c1 mit Text', 'c2'],
    ]);
    const c = model.spalten[2];
    expect({ titel: c.titel, ohneLimit: c.titelOhneLimit, limit: c.limit }).toEqual({
      titel: 'C (2)',
      ohneLimit: 'C',
      limit: 2,
    });
  });

  it('Umbenennen erhält den Rest der Zeile im Wortlaut', () => {
    const r = benenneSpalteUm(T, { spalte: 1, titel: 'Neu', limitErhalten: true });
    expect(r.ok).toBe(true);
    expect(zeile(r.text, 4)).toBe('## Neu %% offen bis zum Ende');
  });
});
