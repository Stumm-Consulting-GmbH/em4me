// 4T-000844 (Epic 3E-000147): Die reinen Helfer des Inhaltsverzeichnis-Panels
// (Story 4S-000753): Pfad-Zuordnung des gelesenen Kapitels, Schrittweite der
// Leseführung und Beschriftung.
//
// 4T-002946: aus test/unit/renderer/book-panel.test.js geschnitten, damit diese
// unter dem Größen-Budget bleibt; die Fälle selbst sind unverändert. Sie
// brauchen weder Panel-Markup noch den Stub des Preload-Namensraums.
import { describe, it, expect } from 'vitest';
import { setPlatformForTests } from '../../../src/shared/platform.js';
import {
  chapterLabel,
  chapterPathFromFile,
  pathKey,
  readingTarget,
} from '../../../src/renderer/modules/books/book-helpers.js';

const BOOK_DIR = 'C:\\Bücher\\Reise nach Ithaka';

describe('Reine Helfer (4T-000844)', () => {
  // 4T-001276 (Epic 3E-000232): Trenner und Schluss-Trenner vereinheitlicht `pathKey`
  // unverändert selbst; die SCHREIBWEISE kommt seither von der zentralen
  // Plattform-Auskunft und ist damit plattformabhängig. Als Paar geprüft.
  it('pathKey vereinheitlicht Trenner, Schluss-Trenner und Schreibweise', () => {
    setPlatformForTests('win32');
    expect(pathKey('Teil 1\\Aufbruch.MD')).toBe('teil 1/aufbruch.md');
    expect(pathKey('C:/Buch/')).toBe('c:/buch');
    setPlatformForTests('linux');
    // Trenner und Schluss-Trenner unverändert vereinheitlicht, Schreibweise erhalten.
    expect(pathKey('Teil 1\\Aufbruch.MD')).toBe('Teil 1/Aufbruch.MD');
    expect(pathKey('C:/Buch/')).toBe('C:/Buch');
    setPlatformForTests(undefined);
    expect(pathKey(null)).toBe('');
  });

  it('chapterPathFromFile liefert den buch-relativen Pfad in Datei-Schreibweise', () => {
    expect(chapterPathFromFile(BOOK_DIR, `${BOOK_DIR}\\Teil 1\\Aufbruch.md`)).toBe(
      'Teil 1/Aufbruch.md',
    );
  });

  // 4T-001276 (Epic 3E-000232): Die Grenzprüfung «liegt die Datei im Buch-Ordner»
  // fragt seither die zentrale Plattform-Auskunft. Ob eine abweichend
  // geschriebene Ordner-Angabe denselben Ordner meint, ist damit eine Frage an
  // das Dateisystem und keine Konstante — geprüft als Paar mit injizierter
  // Plattform. Vorher stand hier nur der Windows-Fall, kommentiert mit
  // «Schreibweise des Ordners egal (Windows-Dateisystem)»; unter Linux war er rot.
  it('deutet eine abweichend geschriebene Ordner-Angabe je Dateisystem', () => {
    setPlatformForTests('win32');
    // Ergebnis bleibt die Schreibweise der DATEI, verglichen wird über den Schlüssel.
    expect(chapterPathFromFile(BOOK_DIR.toLowerCase(), `${BOOK_DIR}/Teil 2/Heimkehr.md`)).toBe(
      'Teil 2/Heimkehr.md',
    );
    setPlatformForTests('linux');
    // Ein anders geschriebener Ordner ist hier ein ANDERER Ordner; die Datei
    // liegt damit ausserhalb.
    expect(
      chapterPathFromFile(BOOK_DIR.toLowerCase(), `${BOOK_DIR}/Teil 2/Heimkehr.md`),
    ).toBeNull();
    // Bei übereinstimmender Schreibweise greift die Grenze unverändert.
    expect(chapterPathFromFile(BOOK_DIR, `${BOOK_DIR}/Teil 2/Heimkehr.md`)).toBe(
      'Teil 2/Heimkehr.md',
    );
    setPlatformForTests(undefined);
  });

  it('chapterPathFromFile lehnt Dateien ausserhalb des Buch-Ordners ab', () => {
    expect(chapterPathFromFile(BOOK_DIR, 'C:\\Woanders\\Datei.md')).toBeNull();
    // Praefix-Falle: derselbe Namensanfang ist kein Unterordner.
    expect(chapterPathFromFile(BOOK_DIR, `${BOOK_DIR} Anhang\\Datei.md`)).toBeNull();
    expect(chapterPathFromFile(BOOK_DIR, BOOK_DIR)).toBeNull();
    expect(chapterPathFromFile('', 'C:\\Datei.md')).toBeNull();
  });

  it('readingTarget geht in der Lese-Ordnung vor und zurueck', () => {
    const order = ['a.md', 'b.md', 'c.md'];
    expect(readingTarget(order, 'a.md', 1)).toBe('b.md');
    expect(readingTarget(order, 'b.md', -1)).toBe('a.md');
    expect(readingTarget(order, 'c.md', 1)).toBeNull();
    expect(readingTarget(order, 'a.md', -1)).toBeNull();
  });

  it('readingTarget startet ohne gelesenes Kapitel beim ersten Kapitel', () => {
    const order = ['a.md', 'b.md'];
    // Beim Oeffnen steht der Reiter auf der Buch-Datei: "vor" ist der
    // Einstieg, "zurueck" hat kein Ziel.
    expect(readingTarget(order, null, 1)).toBe('a.md');
    expect(readingTarget(order, null, -1)).toBeNull();
    expect(readingTarget([], null, 1)).toBeNull();
  });

  // 4T-001775 (Epic 3E-000304): Seit der Umstellung auf die gemeinsame
  // Beschriftungs-Funktion fallen ALLE als Markdown gefuehrten Endungen, nicht
  // allein `.md`; vorher behielt ein Kapitel `Hafen.markdown` seine Endung,
  // waehrend der Reiter derselben Datei sie schon nicht mehr trug. Eine fremde
  // Endung bleibt stehen.
  it('chapterLabel zeigt den Dateinamen ohne Ordner und Endung', () => {
    expect(chapterLabel('Teil 1/Der Hafen.md')).toBe('Der Hafen');
    expect(chapterLabel('Anhang.MD')).toBe('Anhang');
    expect(chapterLabel('Teil 1/Der Hafen.markdown')).toBe('Der Hafen');
    expect(chapterLabel('Anhang.mkd')).toBe('Anhang');
    expect(chapterLabel('Notiz.mdx')).toBe('Notiz.mdx');
    expect(chapterLabel('')).toBe('');
  });
});
