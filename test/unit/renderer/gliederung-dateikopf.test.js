// @vitest-environment jsdom
// 4T-002932 AK7 (Fehler 5 der Abnahme vom 2026-11-28): Der Dateikopf am
// Dokument-Anfang erscheint weder im Inhaltsverzeichnis noch in der Faltung.
//
// **Anlass.** Der Syntax-Baum des Editors liest `schlüssel: wert` vor der
// schließenden `---`-Zeile als Überschrift mit Unterstrich-Zeile. Die gerenderte
// Ansicht und der Inhaltsverzeichnis-Block schneiden den Kopf vorher ab, die
// Falt-Struktur nicht; aus ihr liest das Inhaltsverzeichnis-Panel seine
// Einträge. Schaltet der Anwender den Zeilenumbruch eines Dokuments um, schreibt
// das Programm `word-wrap: true` in den Kopf, und das Panel zeigte die Zeile als
// Eintrag.
//
// **Was geprüft wird.** Die Überschriften und Falt-Bereiche der Falt-Struktur
// beginnen erst hinter dem Kopf; eine echte Überschrift mit Unterstrich-Zeile im
// Text bleibt ein Eintrag, und ein `---` ohne Schluss-Zeile ist kein Kopf.
import { describe, it, expect } from 'vitest';
import './api-stub.js';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { zustandMitVollemBaum } from './syntax-baum-helfer.js';

const { computeFoldStructure } = await import('../../../src/renderer/modules/editor/folding.js');

// Stabilitätsregel 38: `ensureSyntaxTree` allein genügt nicht, der Zustand
// behielte den Baum seiner Anlage; die Hilfe übernimmt den vollständigen Baum.
function struktur(text) {
  const state = EditorState.create({ doc: text, extensions: [markdown()] });
  return computeFoldStructure(zustandMitVollemBaum(state));
}
const zeilen = (s) => s.headings.map((h) => h.fromLine);

describe('Inhaltsverzeichnis und Faltung: Dateikopf', () => {
  it('zeigt die Zeile «word-wrap: true» des Kopfs nicht als Überschrift', () => {
    const s = struktur('---\nword-wrap: true\n---\n\n# Titel\n');
    expect(zeilen(s)).toEqual([5]);
  });

  it('übergeht jede Zeile eines Kopfs mit mehreren Angaben und Liste', () => {
    const s = struktur(
      '---\ntitle: Notiz\ntags:\n  - eins\n  - zwei\nword-wrap: true\n---\n\n## Text\n',
    );
    expect(zeilen(s)).toEqual([9]);
    expect(s.allRegions.every((r) => r.fromLine > 7)).toBe(true);
  });

  it('übergeht auch einen Kopf, der mit «...» schließt', () => {
    const s = struktur('---\nword-wrap: true\n...\n\n# Titel\n');
    expect(zeilen(s)).toEqual([5]);
  });

  it('behält eine echte Überschrift mit Unterstrich-Zeile hinter dem Kopf', () => {
    const s = struktur('---\nword-wrap: true\n---\n\nEchter Titel\n------------\n\nText\n');
    expect(s.headings.map((h) => [h.fromLine, h.level])).toEqual([[5, 2]]);
  });

  it('behält Überschriften mit Unterstrich-Zeile in einem Dokument ohne Kopf', () => {
    const s = struktur('Titel\n=====\n\nText\n\nUnter\n-----\n');
    expect(s.headings.map((h) => [h.fromLine, h.level])).toEqual([
      [1, 1],
      [6, 2],
    ]);
  });

  it('wertet ein «---» ohne Schluss-Zeile nicht als Kopf', () => {
    const s = struktur('---\n\nTitel\n=====\n\nText\n');
    expect(zeilen(s)).toEqual([3]);
  });
});
