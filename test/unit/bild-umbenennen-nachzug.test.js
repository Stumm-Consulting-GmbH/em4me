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
// `angaben` trägt seit 4T-003143 die Auskunft des Hauptprozesses:
// `bereichsWurzel` und `gleichnamige` (weitere Dateien mit dem alten Namen).
const nachzug = (text, renames = [BILD], contextPath = '/bereich/Notiz.md', angaben = {}) =>
  computeLinkRewrites(text, { renames, contextPath, ...angaben }).newContent;
const WURZEL = { bereichsWurzel: '/bereich' };
const UNTEN = '/bereich/notizen/Notiz.md';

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
  // 4T-003143 (Entscheidung E4): Das Dokument liegt seither einen Ordner tiefer,
  // sodass der Sprung im Bereich bleibt; bis dahin stieg der Fall aus dem
  // Bereich hinaus, was die Anzeige ablehnt (Fall R5 unten).
  it('Wiki-Einbettung mit führendem ../ und passendem Ordner zieht nach', () => {
    expect(nachzug('![[../bilder/bild.png]]\n', [BILD], UNTEN, WURZEL)).toBe(
      '![[../bilder/foto.png]]\n',
    );
  });

  it('AK3: Verweise auf Markdown-Dokumente ziehen unverändert nach', () => {
    const r = umbenennung('/bereich/Alt.md', '/bereich/Neu.md');
    const text = '[[Alt]], [[Alt.md]], [Text](Alt.md) und ![x](Alt.md)\n';
    expect(nachzug(text, [r])).toBe('[[Neu]], [[Neu.md]], [Text](Neu.md) und ![x](Neu.md)\n');
  });
});

// 4T-003143 (Epic 3E-000488, Story 4S-000231): Der Nachzug folgt der Regel, nach
// der die Anzeige ein Bild findet: zuerst der Ort neben dem Dokument, innerhalb
// der Grenze (Bereichs-Wurzel, sonst Ordner des Dokuments), dann die
// Namens-Suche über die Pfad-Endung. Ein Rückstrich trennt Ordner wie ein
// Schrägstrich und bleibt in der Schreibweise des Verweises stehen.
describe('Rückstrich, Ordner-Sprung und gleichnamige Bilder (4T-003143)', () => {
  const R = String.raw;
  const NEBEN = { ...WURZEL, gleichnamige: ['/bereich/bild.png'] };

  it('R1: Wiki-Einbettung mit Rückstrich behält ihren Ordner', () => {
    expect(nachzug(R`![[bilder\bild.png]]` + '\n', [BILD], undefined, WURZEL)).toBe(
      R`![[bilder\foto.png]]` + '\n',
    );
  });

  it('R2: Markdown-Einbettung mit Rückstrich behält ihren Ordner', () => {
    expect(nachzug(R`![x](bilder\bild.png)` + '\n', [BILD], undefined, WURZEL)).toBe(
      R`![x](bilder\foto.png)` + '\n',
    );
  });

  // Die Karte schreibt einen Wert mit Rückstrich in Anführungszeichen und
  // verdoppelt ihn dort (`packeKartenVerweisWert`); gelesen ergibt das
  // `bilder\foto.png`.
  it('R3: Bild-Angabe einer Canvas-Karte mit Rückstrich behält ihren Ordner', () => {
    const flaeche = (wert) =>
      ['```perspective-canvas', `!karte k1 x=0 y=0 b=200 h=100 bild=${wert}`, '```', ''].join('\n');
    const neu = R`"bilder\\foto.png"`;
    expect(nachzug(flaeche(R`bilder\bild.png`), [BILD], undefined, WURZEL)).toBe(flaeche(neu));
    expect(nachzug(flaeche(R`"bilder\\bild.png"`), [BILD], undefined, WURZEL)).toBe(flaeche(neu));
  });

  it('R4: Ordner-Sprung mit Rückstrich zieht nach', () => {
    expect(nachzug(R`![[..\bilder/bild.png]]` + '\n', [BILD], UNTEN, WURZEL)).toBe(
      R`![[..\bilder/foto.png]]` + '\n',
    );
  });

  it('R5: Ordner-Sprung aus dem Bereich hinaus bleibt stehen', () => {
    const text = '![[../bilder/bild.png]]\n';
    expect(nachzug(text, [BILD], undefined, WURZEL)).toBe(text);
    // Ohne Bereich ist der Ordner des Dokuments die Grenze.
    expect(nachzug(text)).toBe(text);
  });

  it('R6: ./bild.png meint das Bild neben dem Dokument', () => {
    const text = '![[./bild.png]]\n';
    expect(nachzug(text, [BILD], undefined, NEBEN)).toBe(text);
  });

  it('R7: bloßer Name mit gleichnamigem Bild neben dem Dokument bleibt stehen', () => {
    const text = '![[bild.png]] und cover: "[[bild.png]]"\n';
    expect(nachzug(text, [BILD], undefined, NEBEN)).toBe(text);
  });

  it('R8: Rückstrich-Verweis auf ein gleichnamiges Bild in anderem Ordner bleibt stehen', () => {
    const r = umbenennung('/bereich/andere/bild.png', '/bereich/andere/foto.png');
    const text = R`![[bilder\bild.png]]` + '\n';
    expect(nachzug(text, [r], undefined, WURZEL)).toBe(text);
  });

  it('R9: Verweise auf Dokumente mit Rückstrich behalten ihren Ordner', () => {
    const r = umbenennung('/bereich/sub/Alt.md', '/bereich/sub/Neu.md');
    expect(nachzug(R`[T](sub\Alt.md)` + '\n', [r], undefined, WURZEL)).toBe(
      R`[T](sub\Neu.md)` + '\n',
    );
    const flaeche = (wert) =>
      ['```perspective-canvas', `!karte k1 x=0 y=0 b=200 h=100 doc=${wert}`, '```', ''].join('\n');
    expect(nachzug(flaeche(R`"sub\\Alt.md"`), [r], undefined, WURZEL)).toBe(
      flaeche(R`"sub\\Neu.md"`),
    );
  });

  it('R10: kodierter Rückstrich %5C behält Ordner und Kodierung', () => {
    expect(nachzug('![x](bilder%5Cbild.png)\n', [BILD], undefined, WURZEL)).toBe(
      '![x](bilder%5Cfoto.png)\n',
    );
  });

  it('R11: bloßer Name bleibt stehen, wenn ein zweites Bild so heißt', () => {
    const text = '![[bild.png]]\n';
    const angaben = { ...WURZEL, gleichnamige: ['/bereich/andere/bild.png'] };
    expect(nachzug(text, [BILD], undefined, angaben)).toBe(text);
    // Mit Ordner-Anteil ist der Verweis eindeutig und zieht nach.
    expect(nachzug('![[bilder/bild.png]]\n', [BILD], undefined, angaben)).toBe(
      '![[bilder/foto.png]]\n',
    );
    // Ein gleichnamiges Bild außerhalb der Grenze zählt nicht.
    const fern = { ...WURZEL, gleichnamige: ['/anderswo/bild.png'] };
    expect(nachzug(text, [BILD], undefined, fern)).toBe('![[foto.png]]\n');
  });

  it('R12: Pfad, der über die Wurzel des Dateisystems steigt, bleibt stehen', () => {
    const r = umbenennung('/bild.png', '/foto.png');
    const text = '![x](../../bild.png)\n';
    expect(nachzug(text, [r], undefined, WURZEL)).toBe(text);
  });

  it('G1: ./bilder/bild.png zieht nach', () => {
    expect(nachzug('![[./bilder/bild.png]]\n', [BILD], undefined, WURZEL)).toBe(
      '![[./bilder/foto.png]]\n',
    );
  });

  it('G2: Ordner-Sprung innerhalb des Bereichs zieht nach', () => {
    expect(nachzug('![[../bilder/bild.png]]\n', [BILD], UNTEN, WURZEL)).toBe(
      '![[../bilder/foto.png]]\n',
    );
    expect(nachzug('![x](../bilder/bild.png)\n', [BILD], UNTEN, WURZEL)).toBe(
      '![x](../bilder/foto.png)\n',
    );
  });

  it('Unterseiten-Form /bilder/bild.png ist kein Bild-Pfad und bleibt stehen', () => {
    const text = '![[/bilder/bild.png]]\n';
    expect(nachzug(text, [BILD], undefined, WURZEL)).toBe(text);
  });
});
