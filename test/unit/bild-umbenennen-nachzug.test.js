// 4T-003049 (Epic 3E-000463, Story 4S-000231, AK1): Beim Umbenennen einer
// Bilddatei ziehen die Verweise nach, in allen drei Schreibweisen.
//
// **Befund.** Der Umschreibe-Kern suchte Wiki-Ziele allein über den Namen ohne
// Markdown-Endung (`![[bild.png]]` und `cover: "[[bild.png]]"` fanden keine
// Umbenennung), und der Ausdruck der Markdown-Links trifft nur
// Markdown-Endungen (`![](bild.png)` zog nirgends nach). Nach dem Umbenennen
// zeigten die Dokumente den Hinweis auf ein fehlendes Bild.
//
// **Verhalten nach der Behebung.** Ein Ziel mit anderer als Markdown-Endung
// wird über den vollen Dateinamen samt Endung gesucht, wie die Anwendung es
// anzeigt; Bild-Einbettungen `![…](…)` mit beliebiger Endung ziehen nach.
// Verweise auf Markdown-Dokumente ziehen unverändert nach (AK3).
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { computeLinkRewrites } = require('../../src/shared/link-rewrite.js');

// Umbenennung wie `renamesFromPairs` in src/main/documents/link-update.js.
const umbenennung = (von, nach) => ({
  oldBase: von
    .split('/')
    .pop()
    .replace(/\.[^.]+$/, ''),
  newBase: nach
    .split('/')
    .pop()
    .replace(/\.[^.]+$/, ''),
  oldAbs: von,
  newAbs: nach,
});
const BILD = umbenennung('/bereich/bilder/bild.png', '/bereich/bilder/foto.png');
const nachzug = (text, renames = [BILD], contextPath = '/bereich/Notiz.md') =>
  computeLinkRewrites(text, { renames, contextPath }).newContent;

describe('Bild umbenennen zieht die Verweise nach (4T-003049)', () => {
  it('AK1: Wiki-Einbettung ![[bild.png]]', () => {
    expect(nachzug('Vorher ![[bild.png]] nachher\n')).toBe('Vorher ![[foto.png]] nachher\n');
  });

  it('AK1: Wiki-Einbettung mit Größe ![[bild.png|200]]', () => {
    expect(nachzug('![[bild.png|200]]\n')).toBe('![[foto.png|200]]\n');
  });

  it('AK1: relative Markdown-Einbettung ![](bilder/bild.png)', () => {
    expect(nachzug('![Ein Bild](bilder/bild.png)\n')).toBe('![Ein Bild](bilder/foto.png)\n');
  });

  it('AK1: Markdown-Einbettung in Klammer-Form mit Leerzeichen', () => {
    const r = umbenennung('/bereich/mein bild.png', '/bereich/dein bild.png');
    expect(nachzug('![x](<mein bild.png>)\n', [r])).toBe('![x](<dein bild.png>)\n');
  });

  it('AK1: Titelbild im Kopf cover: "[[bild.png]]"', () => {
    const text = '---\ntitle: Notiz\ncover: "[[bild.png]]"\n---\n\nText\n';
    expect(nachzug(text)).toBe('---\ntitle: Notiz\ncover: "[[foto.png]]"\n---\n\nText\n');
  });

  it('ein Bild gleichen Namens mit anderer Endung bleibt unberührt', () => {
    const text = '![[bild.jpg]] und ![](bilder/bild.jpg)\n';
    expect(nachzug(text)).toBe(text);
  });

  // Zweitblick Runde 4, Nr. 2: Ein Wiki-Ziel mit Ordner-Anteil zieht nur nach,
  // wenn der Ordner-Anteil zum umbenannten Bild passt.
  it('Wiki-Einbettung mit passendem Ordner-Anteil zieht nach', () => {
    expect(nachzug('![[bilder/bild.png]]\n')).toBe('![[bilder/foto.png]]\n');
  });

  it('Wiki-Einbettung auf ein gleichnamiges Bild in einem anderen Ordner bleibt unberührt', () => {
    const text = '![[unterordner/bild.png]] und cover: "[[andere/bild.png]]"\n';
    expect(nachzug(text)).toBe(text);
  });

  // Zweitblick Runde 5, Nr. 1: Unter Windows kommt der alte Pfad mit `\\`
  // (`path.resolve` in src/main/ipc/rename.js); der Ordner-Anteil passt trotzdem.
  it('Wiki-Einbettung mit Ordner-Anteil zieht auch bei einem Windows-Pfad nach', () => {
    const r = {
      oldBase: 'bild',
      newBase: 'foto',
      oldAbs: 'C:\\bereich\\bilder\\bild.png',
      newAbs: 'C:\\bereich\\bilder\\foto.png',
    };
    const text = '![[bilder/bild.png]] und ![[andere/bild.png]]\n';
    expect(nachzug(text, [r], 'C:\\bereich\\Notiz.md')).toBe(
      '![[bilder/foto.png]] und ![[andere/bild.png]]\n',
    );
  });

  // Zweitblick Runde 5, Nr. 2: Ein führendes `../` zählt nicht zum Ordner-Anteil.
  it('Wiki-Einbettung mit führendem ../ und passendem Ordner zieht nach', () => {
    expect(nachzug('![[../bilder/bild.png]]\n')).toBe('![[../bilder/foto.png]]\n');
  });

  it('AK3: Verweise auf Markdown-Dokumente ziehen unverändert nach', () => {
    const r = umbenennung('/bereich/Alt.md', '/bereich/Neu.md');
    const text = '[[Alt]], [[Alt.md]], [Text](Alt.md) und ![x](Alt.md)\n';
    expect(nachzug(text, [r])).toBe('[[Neu]], [[Neu.md]], [Text](Neu.md) und ![x](Neu.md)\n');
  });
});
