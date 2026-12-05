// 4T-000322 (Epic 3E-000058): Unit-Tests für die Bereichs-Pfad-Logik
// (src/main/area/area-path.js). Die Innerhalb-Prüfung ist die eine Grenze aller
// Bereichs-Pfade; Windows-Fälle (Groß/Klein, gemischte Trenner, `..`,
// Präfix-Nachbarn) sind hier abgesichert.
import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import {
  isSamePath,
  isInsideArea,
  innersteBereichsWurzel,
  areaFromRootPath,
  updatedRecentAreas,
  updatedRecentPaths,
  withoutRecentPath,
  sortedAreaListing,
  sanitizeNewFileName,
  sanitizeNewFolderName,
  kopierNameKandidat,
} from '../../src/main/area/area-path.js';
import { createRequire } from 'node:module';

// 4T-001203: Die Plattform-Eigenschaft wird ueber DIESELBE Modul-Instanz
// gesetzt, die area-path.js benutzt. Vitest fuehrt fuer 'import' und
// 'require' getrennte Instanzen (Muster area-search.test.js).
const { setPlatformForTests } = createRequire(import.meta.url)('../../src/shared/platform.js');

// 4T-001250 (Epic 3E-000124): Wirts-gerechter Pfad aus der gewachsenen
// Windows-Schreibweise. Die Faelle dieser Datei pruefen Fach-Logik und NICHT
// die Windows-Pfad-Syntax; mit fest verdrahteten Laufwerksbuchstaben liefen
// sie trotzdem nur unter Windows, weil path.resolve 'C:\...' auf anderen
// Plattformen als RELATIVEN Pfad liest und das Arbeitsverzeichnis davorsetzt.
//
// Der Laufwerksbuchstabe wird zum ERSTEN Pfad-Segment und nicht etwa
// weggelassen: Sonst faenden 'C:\Daten' und 'D:\Daten' auf der Zielplattform
// zusammen, und gerade die Faelle, die verschiedene Laufwerke auseinander
// halten sollen, schluegen ins Gegenteil um (belegt am 2026-08-28).
// Klein geschrieben, damit zwei Schreibweisen desselben Laufwerks dasselbe
// Segment ergeben und die Schreibweisen-Faelle weiter greifen.
//
// Unter Windows ist der Umrechner die Identitaet, die Haupt-Plattform prueft
// also unveraendert weiter.
const P = (w) =>
  process.platform === 'win32'
    ? w
    : `/${w[0].toLowerCase()}/${w.slice(3)}`.split('\\').join('/').replace(/\/+/g, '/');

const ROOT = P('C:\\Daten\\Notizen');

// 4T-001250 (Epic 3E-000124): Die Faelle ausserhalb der Paar-Tests pruefen die
// case-INSENSITIVE Pfad-Identitaet — dass abweichende Schreibung und
// gemischte Trenner denselben Ort meinen. Das ist eine Eigenschaft von
// Windows und macOS, nicht von Linux, und sie hing bisher stillschweigend an
// der realen Plattform des Rechners. Ausdruecklich gesetzt laufen sie ueberall
// und pruefen weiterhin genau das, was sie meinen (Vorbild: die Pinnung in
// test/unit/renderer/area.test.js). Die Paar-Tests unten setzen ihre eigene
// Plattform und gewinnen ueber diese Vorbelegung.
beforeEach(() => setPlatformForTests('win32'));

afterEach(() => {
  setPlatformForTests(undefined);
});

// 4T-001203 (Epic 3E-000121): Paar-Tests beider Dateisystem-Verhaltensweisen —
// dieselbe Grenz-Entscheidung, einmal case-insensitiv (Windows/macOS), einmal
// case-sensitiv (Linux). Die uebrigen Faelle dieser Datei laufen auf der
// realen Plattform (Windows) und belegen das unveraenderte Bestands-Verhalten.
describe('Bereichs-Grenze je Dateisystem-Verhalten (4T-001203)', () => {
  it('linux: abweichende Schreibung liegt AUSSERHALB, exakte innerhalb', () => {
    setPlatformForTests('linux');
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen\\Sub\\a.md'))).toBe(true);
    expect(isInsideArea(ROOT, P('c:\\daten\\NOTIZEN\\a.md'))).toBe(false);
    expect(isSamePath(ROOT, P('c:/daten/notizen/'))).toBe(false);
    expect(isSamePath(ROOT, P('C:/Daten/Notizen/'))).toBe(true);
  });

  it('darwin: abweichende Schreibung liegt innerhalb (wie Windows)', () => {
    setPlatformForTests('darwin');
    expect(isInsideArea(ROOT, P('c:\\daten\\NOTIZEN\\a.md'))).toBe(true);
    expect(isSamePath(ROOT, P('c:/daten/notizen/'))).toBe(true);
  });
});

describe('isInsideArea (4T-000322)', () => {
  it('Dateien im Bereich und in Unterordnern liegen innerhalb', () => {
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen\\a.md'))).toBe(true);
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen\\Sub\\Tiefer\\b.md'))).toBe(true);
  });

  it('der Wurzelordner selbst zählt als innerhalb', () => {
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen'))).toBe(true);
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen\\'))).toBe(true);
  });

  it('Groß-/Kleinschreibung und gemischte Trenner sind egal', () => {
    expect(isInsideArea(ROOT, P('c:\\daten\\NOTIZEN\\a.md'))).toBe(true);
    expect(isInsideArea(ROOT, P('C:/Daten/Notizen/Sub/a.md'))).toBe(true);
    expect(isInsideArea(P('C:/daten/notizen'), P('C:\\Daten\\Notizen\\a.md'))).toBe(true);
  });

  it('Präfix-Nachbarn matchen nicht', () => {
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen2\\a.md'))).toBe(false);
    expect(isInsideArea(ROOT, P('C:\\Daten\\NotizenArchiv\\a.md'))).toBe(false);
  });

  it('..-Ausbrüche werden aufgelöst und abgewiesen', () => {
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen\\..\\Geheim\\a.md'))).toBe(false);
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen\\Sub\\..\\..\\a.md'))).toBe(false);
    // Aufgelöst wieder innerhalb: erlaubt.
    expect(isInsideArea(ROOT, P('C:\\Daten\\Notizen\\Sub\\..\\a.md'))).toBe(true);
  });

  it('außerhalb, andere Laufwerke und Nicht-Strings liegen außerhalb', () => {
    expect(isInsideArea(ROOT, P('D:\\Daten\\Notizen\\a.md'))).toBe(false);
    expect(isInsideArea(ROOT, P('C:\\Woanders\\a.md'))).toBe(false);
    expect(isInsideArea(ROOT, '')).toBe(false);
    expect(isInsideArea(ROOT, null)).toBe(false);
    expect(isInsideArea(null, P('C:\\Daten\\Notizen\\a.md'))).toBe(false);
  });
});

describe('isSamePath (4T-000322)', () => {
  it('erkennt denselben Ordner über Schreibweisen hinweg', () => {
    expect(isSamePath(ROOT, P('c:/daten/notizen/'))).toBe(true);
    expect(isSamePath(ROOT, P('C:\\Daten\\Notizen\\Sub'))).toBe(false);
    expect(isSamePath(null, null)).toBe(false);
  });
});

describe('updatedRecentAreas (4T-000325)', () => {
  it('setzt den jüngsten Bereich nach vorn und dedupliziert über Pfad-Gleichheit', () => {
    const list = [P('C:\\A'), P('C:\\B')];
    expect(updatedRecentAreas(list, P('C:\\C'))).toEqual([P('C:\\C'), P('C:\\A'), P('C:\\B')]);
    // Erneutes Öffnen (andere Schreibweise) rückt nach vorn statt zu duplizieren.
    expect(updatedRecentAreas([P('C:\\A'), P('C:\\B')], P('c:/b/'))).toEqual([
      P('c:\\b'),
      P('C:\\A'),
    ]);
  });

  it('kappt auf die Maximal-Länge und toleriert kaputte Eingaben', () => {
    const list = Array.from({ length: 10 }, (_, i) => `C:\\Ordner${i}`);
    const result = updatedRecentAreas(list, P('C:\\Neu'));
    expect(result).toHaveLength(10);
    expect(result[0]).toBe(P('C:\\Neu'));
    expect(result).not.toContain(P('C:\\Ordner9'));
    expect(updatedRecentAreas(null, P('C:\\Neu'))).toEqual([P('C:\\Neu')]);
    expect(updatedRecentAreas([42, null, P('C:\\A')], '')).toEqual([P('C:\\A')]);
  });
});

// 4T-000888 (Epic 3E-000168): Derselbe Listen-Aufbau trägt seit dem
// Konsistenz-Auftrag auch die Listen „Zuletzt geöffnete Bücher" und „Zuletzt
// geöffnete Bücherregale" (Store-Schlüssel 'recentBooks'/'recentShelves').
describe('updatedRecentPaths (4T-000888)', () => {
  it('setzt den jüngsten Ordner nach vorn und dedupliziert über Pfad-Gleichheit', () => {
    // 4T-000888
    expect(updatedRecentPaths([P('C:\\Buch1'), P('C:\\Buch2')], P('C:\\Buch3'))).toEqual([
      P('C:\\Buch3'),
      P('C:\\Buch1'),
      P('C:\\Buch2'),
    ]);
    // Erneutes Öffnen desselben Buches (andere Schreibweise, Trenner, Schluss-
    // Trenner) rückt nach vorn statt eine Dublette anzulegen.
    expect(updatedRecentPaths([P('C:\\Buch1'), P('C:\\Buch2')], P('c:/buch2/'))).toEqual([
      P('c:\\buch2'),
      P('C:\\Buch1'),
    ]);
  });

  it('kappt auf die Maximal-Länge und toleriert kaputte Eingaben', () => {
    // 4T-000888
    const list = Array.from({ length: 10 }, (_, i) => P(`C:\\Regal${i}`));
    const result = updatedRecentPaths(list, P('C:\\Neu'));
    expect(result).toHaveLength(10);
    expect(result[0]).toBe(P('C:\\Neu'));
    expect(result).not.toContain(P('C:\\Regal9'));
    // Eigene Kappungs-Grenze und defekte Eingaben.
    expect(updatedRecentPaths(list, P('C:\\Neu'), 3)).toEqual([
      P('C:\\Neu'),
      P('C:\\Regal0'),
      P('C:\\Regal1'),
    ]);
    expect(updatedRecentPaths(null, P('C:\\Neu'))).toEqual([P('C:\\Neu')]);
    expect(updatedRecentPaths([42, null, P('C:\\A')], '')).toEqual([P('C:\\A')]);
  });
});

describe('withoutRecentPath (4T-000888)', () => {
  it('trägt genau den angegebenen Eintrag aus (Ziel existiert nicht mehr)', () => {
    // 4T-000888
    const list = [P('C:\\Buch1'), P('C:\\Buch2'), P('C:\\Buch3')];
    expect(withoutRecentPath(list, P('C:\\Buch2'))).toEqual([P('C:\\Buch1'), P('C:\\Buch3')]);
    // Pfad-Gleichheit statt String-Gleichheit (Schreibweise, Trenner).
    expect(withoutRecentPath(list, P('c:/BUCH1/'))).toEqual([P('C:\\Buch2'), P('C:\\Buch3')]);
    // Unbekanntes Ziel und defekte Eingaben lassen die Liste unverändert.
    expect(withoutRecentPath(list, P('C:\\Fremd'))).toEqual(list);
    expect(withoutRecentPath(list, '')).toEqual(list);
    expect(withoutRecentPath(null, P('C:\\Buch1'))).toEqual([]);
    expect(withoutRecentPath([42, null, P('C:\\A')], P('C:\\B'))).toEqual([P('C:\\A')]);
  });
});

describe('sortedAreaListing (4T-000327)', () => {
  const isMd = (n) => n.toLowerCase().endsWith('.md');

  it('trennt Ordner und Markdown-Dateien, sortiert locale-bewusst und numerisch', () => {
    const entries = [
      { name: 'zettel.md', isDir: false },
      { name: 'Bild.png', isDir: false },
      { name: 'Ordner10', isDir: true },
      { name: 'ordner2', isDir: true },
      { name: 'Ärger.md', isDir: false },
      { name: 'alpha.md', isDir: false },
    ];
    expect(sortedAreaListing(entries, isMd)).toEqual({
      dirs: ['ordner2', 'Ordner10'],
      files: ['alpha.md', 'Ärger.md', 'zettel.md'],
    });
  });

  it('toleriert kaputte Einträge und leere Eingaben', () => {
    expect(sortedAreaListing(null, isMd)).toEqual({ dirs: [], files: [] });
    expect(sortedAreaListing([null, { name: '' }, { isDir: true }], isMd)).toEqual({
      dirs: [],
      files: [],
    });
  });

  // 4T-001799: Der Kollator wertet den Bindestrich schwächer als den Punkt;
  // über den Namen MIT Endung stand die Vorlage deshalb hinter ihren Kopien.
  // Sortiert wird über den Namen ohne Markdown-Endung, die Endung entscheidet
  // erst bei gleichem Stamm.
  const isMdLang = (n) => /\.(md|markdown)$/i.test(n);
  const datei = (name) => ({ name, isDir: false });

  it('AK1/AK2: die Vorlage steht vor ihren Kopien, die Zahlen bleiben numerisch', () => {
    const entries = ['alpha-10.md', 'alpha.md', 'alpha-1-1.md', 'alpha-2.md', 'alpha-1.md'].map(
      datei,
    );
    expect(sortedAreaListing(entries, isMdLang).files).toEqual([
      'alpha.md',
      'alpha-1.md',
      'alpha-1-1.md',
      'alpha-2.md',
      'alpha-10.md',
    ]);
  });

  it('AK3: gleicher Stamm mit verschiedener Endung ordnet stabil über die Endung', () => {
    const vorwaerts = sortedAreaListing([datei('notiz.md'), datei('notiz.markdown')], isMdLang);
    const rueckwaerts = sortedAreaListing([datei('notiz.markdown'), datei('notiz.md')], isMdLang);
    expect(vorwaerts.files).toEqual(['notiz.markdown', 'notiz.md']);
    expect(rueckwaerts.files).toEqual(vorwaerts.files);
  });

  it('AK4: die Ordner-Ordnung bleibt unverändert', () => {
    const entries = [
      { name: 'alpha', isDir: true },
      { name: 'alpha-1', isDir: true },
      { name: 'alpha.d', isDir: true },
    ];
    expect(sortedAreaListing(entries, isMdLang).dirs).toEqual(['alpha', 'alpha-1', 'alpha.d']);
  });
});

describe('sanitizeNewFileName (4T-000328)', () => {
  it('ergänzt die Markdown-Endung und trimmt', () => {
    expect(sanitizeNewFileName('Notiz')).toBe('Notiz.md');
    expect(sanitizeNewFileName('  Plan.md  ')).toBe('Plan.md');
    expect(sanitizeNewFileName('lesen.markdown')).toBe('lesen.markdown');
    expect(sanitizeNewFileName('Über Ärger')).toBe('Über Ärger.md');
  });

  it('weist Pfad-Segmente, verbotene Zeichen und Leeres ab', () => {
    expect(sanitizeNewFileName('a/b')).toBeNull();
    expect(sanitizeNewFileName('a\\b')).toBeNull();
    expect(sanitizeNewFileName('..')).toBeNull();
    expect(sanitizeNewFileName('a:b')).toBeNull();
    expect(sanitizeNewFileName('a?b')).toBeNull();
    expect(sanitizeNewFileName('')).toBeNull();
    expect(sanitizeNewFileName('   ')).toBeNull();
    expect(sanitizeNewFileName(null)).toBeNull();
  });
});

// 4T-001349 (Epic 3E-000170, AK6/AK7): Der Ordner-Name folgt denselben Regeln
// wie der Datei-Name, ergaenzt aber KEINE Endung — ein '.md' am Ende bliebe
// sonst am Ordner haengen und liesse ihn wie ein Dokument aussehen.
describe('sanitizeNewFolderName (4T-001349)', () => {
  it('trimmt und laesst den Namen im Uebrigen unveraendert', () => {
    expect(sanitizeNewFolderName('Projekte')).toBe('Projekte');
    expect(sanitizeNewFolderName('  Archiv  ')).toBe('Archiv');
    expect(sanitizeNewFolderName('Über Ärger')).toBe('Über Ärger');
  });

  it('ergänzt keine Markdown-Endung', () => {
    expect(sanitizeNewFolderName('Notizen')).toBe('Notizen');
    expect(sanitizeNewFolderName('Notizen.md')).toBe('Notizen.md');
  });

  it('weist Pfad-Segmente, verbotene Zeichen und Leeres ab', () => {
    expect(sanitizeNewFolderName('a/b')).toBeNull();
    expect(sanitizeNewFolderName('a\\b')).toBeNull();
    expect(sanitizeNewFolderName('.')).toBeNull();
    expect(sanitizeNewFolderName('..')).toBeNull();
    expect(sanitizeNewFolderName('...')).toBeNull();
    expect(sanitizeNewFolderName('a:b')).toBeNull();
    expect(sanitizeNewFolderName('a?b')).toBeNull();
    expect(sanitizeNewFolderName('a*b')).toBeNull();
    expect(sanitizeNewFolderName('a"b')).toBeNull();
    expect(sanitizeNewFolderName('a|b')).toBeNull();
    expect(sanitizeNewFolderName('a<b')).toBeNull();
    expect(sanitizeNewFolderName('')).toBeNull();
    expect(sanitizeNewFolderName('   ')).toBeNull();
    expect(sanitizeNewFolderName(null)).toBeNull();
    expect(sanitizeNewFolderName(undefined)).toBeNull();
  });
});

describe('areaFromRootPath (4T-000322)', () => {
  it('leitet den Bereichsnamen aus dem Ordnernamen ab', () => {
    expect(areaFromRootPath(P('C:\\Daten\\Notizen\\'))).toEqual({
      rootPath: P('C:\\Daten\\Notizen'),
      name: 'Notizen',
    });
    expect(areaFromRootPath('')).toBeNull();
    expect(areaFromRootPath(null)).toBeNull();
  });
});

// 4T-001731 (Epic 3E-000306, E1): Der Namens-Kandidat einer Datei-Kopie. Die
// tragende Aussage ist die zweite: Angehaengt wird an den GANZEN Stamm, eine
// schon vorhandene Endziffer wird nicht hochgezaehlt. Waere es umgekehrt,
// gehoerte die Kopie von 'Konzept-1.md' scheinbar zu 'Konzept.md'.
describe('kopierNameKandidat (4T-001731)', () => {
  it('setzt Bindestrich und Nummer VOR die Endung', () => {
    expect(kopierNameKandidat('Konzept.md', 1)).toBe('Konzept-1.md');
    expect(kopierNameKandidat('Konzept.md', 7)).toBe('Konzept-7.md');
    expect(kopierNameKandidat('Konzept.md', 42)).toBe('Konzept-42.md');
    expect(kopierNameKandidat('Notiz.markdown', 1)).toBe('Notiz-1.markdown');
  });

  it('haengt an eine bereits nummerierte Vorlage an, statt hochzuzaehlen', () => {
    expect(kopierNameKandidat('Konzept-1.md', 1)).toBe('Konzept-1-1.md');
    expect(kopierNameKandidat('Konzept-1-1.md', 2)).toBe('Konzept-1-1-2.md');
    expect(kopierNameKandidat('Bericht-2026.md', 1)).toBe('Bericht-2026-1.md');
  });

  it('laesst das Unterseiten-Trennzeichen stehen (die Kopie bleibt Unterseite)', () => {
    expect(kopierNameKandidat('Prozess∕Schritt.md', 1)).toBe('Prozess∕Schritt-1.md');
  });

  it('behandelt einen Namen ohne Endung und einen mit mehreren Punkten', () => {
    expect(kopierNameKandidat('LIESMICH', 1)).toBe('LIESMICH-1');
    // path.parse nimmt die LETZTE Endung; alles davor ist Stamm.
    expect(kopierNameKandidat('archiv.2026.md', 1)).toBe('archiv.2026-1.md');
  });

  it('weist unbrauchbare Vorlagen und Nummern ab', () => {
    expect(kopierNameKandidat('', 1)).toBeNull();
    expect(kopierNameKandidat('   ', 1)).toBeNull();
    expect(kopierNameKandidat(null, 1)).toBeNull();
    expect(kopierNameKandidat(undefined, 1)).toBeNull();
    // Ein Pfad statt eines Dateinamens: Der Kandidat wuerde sonst den Ordner
    // mitschleppen und die Grenz-Pruefung des Aufrufers taeuschen.
    expect(kopierNameKandidat('Ordner/Konzept.md', 1)).toBeNull();
    expect(kopierNameKandidat('.md', 1)).toBeNull();
    expect(kopierNameKandidat('Konzept.md', 0)).toBeNull();
    expect(kopierNameKandidat('Konzept.md', -1)).toBeNull();
    expect(kopierNameKandidat('Konzept.md', 1.5)).toBeNull();
    expect(kopierNameKandidat('Konzept.md', '1')).toBeNull();
  });

  it('weist einen Kandidaten ab, der als Dateiname unbrauchbar waere', () => {
    // Derselbe Massstab wie der Umbenennen-Dialog (basenameValidationError):
    // Die Vorlage traegt ein verbotenes Zeichen, also traegt es der Kandidat
    // auch — und dann entsteht keine Kopie, statt eines krummen Namens.
    expect(kopierNameKandidat('Fra?ge.md', 1)).toBeNull();
    expect(kopierNameKandidat('A|B.md', 1)).toBeNull();
  });
});

// 4T-001742 (Epic 3E-000309): Ein zusätzliches Öffnen desselben Ordners ist für
// die Zuletzt-Liste ein Öffnen wie jedes andere: Der Eintrag rückt nach vorn,
// ein zweiter entsteht nicht, auch nicht bei anderer Schreibweise.
describe('4T-001742: Zuletzt-Liste beim zusätzlichen Öffnen', () => {
  it('erzeugt keinen zweiten Eintrag für denselben Ordner', () => {
    const vorher = [P('C:\\Notizen'), P('C:\\Archiv')];
    expect(updatedRecentAreas(vorher, P('C:\\Notizen'))).toEqual(vorher);
    const zweimal = updatedRecentAreas(
      updatedRecentAreas(vorher, P('C:\\Archiv')),
      P('c:/notizen/'),
    );
    expect(zweimal).toHaveLength(2);
    expect(zweimal[0]).toBe(P('c:\\notizen'));
  });
});

// 4T-002878 (Epic 3E-000451, Befund des Zweitblicks): Der Schutz der Definition
// im zentralen Schreib-Baustein bekommt die Bereichs-Wurzel aus den offenen
// Bereichen. Eine Tabelle in einem Unterordner muss die Wurzel des Bereichs
// finden, nicht ihren eigenen Ordner, sonst fände die Sicht keinen Index.
describe('innersteBereichsWurzel (4T-002878)', () => {
  it('liefert für eine Datei im Unterordner die Wurzel des Bereichs', () => {
    expect(innersteBereichsWurzel([ROOT], P('C:\\Daten\\Notizen\\Kunden\\kunden.md'))).toBe(ROOT);
  });

  it('wählt bei geschachtelten Bereichen den innersten', () => {
    const innen = P('C:\\Daten\\Notizen\\Kunden');
    expect(innersteBereichsWurzel([ROOT, innen], P('C:\\Daten\\Notizen\\Kunden\\a.md'))).toBe(
      innen,
    );
    expect(innersteBereichsWurzel([innen, ROOT], P('C:\\Daten\\Notizen\\Kunden\\a.md'))).toBe(
      innen,
    );
    expect(innersteBereichsWurzel([innen, ROOT], P('C:\\Daten\\Notizen\\b.md'))).toBe(ROOT);
  });

  it('liefert null außerhalb jedes Bereichs, für Präfix-Nachbarn und ohne Bereiche', () => {
    expect(innersteBereichsWurzel([ROOT], P('C:\\Daten\\Andere\\a.md'))).toBeNull();
    expect(innersteBereichsWurzel([ROOT], P('C:\\Daten\\Notizen2\\a.md'))).toBeNull();
    expect(innersteBereichsWurzel([], P('C:\\Daten\\Notizen\\a.md'))).toBeNull();
    expect(innersteBereichsWurzel(null, P('C:\\Daten\\Notizen\\a.md'))).toBeNull();
    expect(innersteBereichsWurzel(['', null], P('C:\\Daten\\Notizen\\a.md'))).toBeNull();
  });
});
