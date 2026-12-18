// 4T-001524 (Epic 3E-000169): Prüffälle der Ersetzen-Strecke im Hauptprozess.
//
// Geprüft wird an der realen Konstellation und nicht am bequemeren Einzelfall
// (Auflage der Aufgaben-Klasse K3): mehrere Dateien in einem echten
// Bereichs-Ordner, die Fundstellen aus einem echten Suchlauf statt aus der
// Hand, die echte Dokument-Historie statt eines Doppels, abgeschaltete
// Historisierung als Normalfall und ein teilweise fehlschlagendes Schreiben.
//
// Der Grund für diesen Aufwand ist die Zusicherung selbst: Hier schreibt die
// Anwendung viele fremde Dateien auf einmal. Ein Prüffall, der die Sicherung
// nur behauptet, statt sie in der .mdd nachzuschlagen, wäre wertlos.
//
// Setup-Muster wie area-search.test.js (Temp-Verzeichnis je Fall, Aufräumen im
// afterEach). Alle Module kommen über createRequire aus EINEM Modul-Graphen:
// Vitest führt für 'import' und 'require' getrennte Instanzen, und der Vorrat
// der Suche ist Modul-Zustand — über zwei Instanzen fände die Ersetzen-Strecke
// ihren Bezugs-Stand nie.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { sucheImBereich, gibBereichsVorratFrei } = require('../../src/main/area/area-search.js');
const { createAreaReplace } = require('../../src/main/area/area-replace.js');
const { createMddHistory } = require('../../src/main/documents/mdd-history.js');
const mddStore = require('../../src/main/documents/mdd-store.js');
const { writePartLine } = require('../../src/shared/document-parts.js');
const { setBufferOverlay, clearAllBufferOverlays } = require('../../src/main/backlinks.js');

let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ersetzen-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

function lies(p) {
  return fs.readFileSync(p, 'utf8');
}

function mddPfad(p) {
  return p.replace(/\.md$/, '.mdd');
}

// Die echte Historie, ohne Electron: die Fenster kommen als Argumente herein
// (siehe Kopf von mdd-history.js), und der Einstellungs-Speicher ist ein
// schlichter Getter. `historieAn` schaltet die App-Ebene der Drei-Ebenen-
// Auflösung; ab Werk ist sie AUS, und genau das ist der interessante Fall.
function historieFuer(root, historieAn) {
  const store = {
    get: (schluessel, vorgabe) => (schluessel === 'historyEnabled' ? historieAn : vorgabe),
  };
  return createMddHistory({
    getStore: () => store,
    areaOfWindow: () => ({ rootPath: root }),
    readAreaHistoryDefault: async () => undefined,
  });
}

function streckeFuer(root, optionen = {}) {
  const historie = historieFuer(root, !!optionen.historieAn);
  const { ersetzeImBereich } = createAreaReplace({
    resolveHistoryFor: historie.resolveHistoryFor,
    recordMddOnSave: optionen.recordMddOnSave || historie.recordMddOnSave,
  });
  return ersetzeImBereich;
}

// Ein echter Suchlauf, dessen Treffer nach Datei gebündelt werden — genau die
// Form, die der Renderer schickt. Die Offsets stammen damit aus derselben
// Quelle wie im Betrieb und nicht aus einer Nachrechnung im Prüffall.
async function auswahl(root, muster = 'Notiz', flags = 'gm') {
  const ergebnis = await sucheImBereich(root, { muster, flags, generation: 1 });
  const nachPfad = new Map();
  for (const treffer of ergebnis.treffer) {
    const pfad = treffer.sprung.kennung;
    if (!nachPfad.has(pfad)) nachPfad.set(pfad, { pfad, offsets: [] });
    nachPfad.get(pfad).offsets.push(treffer.sprung.offset);
  }
  return nachPfad;
}

function auftrag(zusatz = {}) {
  return { muster: 'Notiz', flags: 'gm', ersetzung: 'Merk', ...zusatz };
}

afterEach(() => {
  vi.restoreAllMocks();
  clearAllBufferOverlays();
  gibBereichsVorratFrei();
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* Aufraeumen ist bestes Bemuehen */
    }
  }
  tmpDirs = [];
});

describe('Bereichsweites Ersetzen: Auftrag und Wirkung', () => {
  it('ersetzt ausschliesslich an den uebergebenen Fundstellen', async () => {
    const root = makeRoot();
    const ziel = write(root, 'alpha.md', 'Notiz eins\nzweite Notiz\ndritte Notiz hier\n');
    const gefunden = (await auswahl(root)).get(ziel);
    expect(gefunden.offsets).toHaveLength(3);

    const ersetzeImBereich = streckeFuer(root);
    // Bewusst nur der erste und der dritte Fund: Der mittlere belegt, dass die
    // Auswahl wirkt und nicht doch alle Treffer ersetzt werden.
    const ergebnis = await ersetzeImBereich(
      root,
      auftrag({ dateien: [{ pfad: ziel, offsets: [gefunden.offsets[0], gefunden.offsets[2]] }] }),
    );

    expect(ergebnis.geaendert).toEqual([{ pfad: ziel, anzahl: 2 }]);
    expect(ergebnis.fehlgeschlagen).toEqual([]);
    expect(ergebnis.veraendert).toEqual([]);
    expect(lies(ziel)).toBe('Merk eins\nzweite Notiz\ndritte Merk hier\n');
  });

  it('ersetzt ueber mehrere Dateien hinweg', async () => {
    const root = makeRoot();
    const alpha = write(root, 'alpha.md', 'Notiz eins\n');
    const beta = write(root, 'unter/beta.md', 'zweite Notiz\nund noch eine Notiz\n');
    const gefunden = await auswahl(root);

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.geaendert).toEqual(
      expect.arrayContaining([
        { pfad: alpha, anzahl: 1 },
        { pfad: beta, anzahl: 2 },
      ]),
    );
    expect(lies(alpha)).toBe('Merk eins\n');
    expect(lies(beta)).toBe('zweite Merk\nund noch eine Merk\n');
  });

  it('wertet Rueckverweise im Regex-Modus aus wie die Dokument-Suche', async () => {
    const root = makeRoot();
    const ziel = write(root, 'alpha.md', 'A-Notiz und B-Notiz\n');
    const gefunden = await auswahl(root, '(\\w+)-Notiz');

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, {
      muster: '(\\w+)-Notiz',
      flags: 'gm',
      ersetzung: 'Notiz-$1',
      regexModus: true,
      dateien: [...gefunden.values()],
    });

    expect(ergebnis.geaendert).toEqual([{ pfad: ziel, anzahl: 2 }]);
    expect(lies(ziel)).toBe('Notiz-A und Notiz-B\n');
  });

  it('nimmt den Ersetzungs-Text ohne Regex-Modus woertlich', async () => {
    const root = makeRoot();
    const ziel = write(root, 'alpha.md', 'A-Notiz\n');
    const gefunden = await auswahl(root, '(\\w+)-Notiz');

    const ersetzeImBereich = streckeFuer(root);
    await ersetzeImBereich(root, {
      muster: '(\\w+)-Notiz',
      flags: 'gm',
      ersetzung: 'Notiz-$1',
      regexModus: false,
      dateien: [...gefunden.values()],
    });

    expect(lies(ziel)).toBe('Notiz-$1\n');
  });
});

describe('Bereichsweites Ersetzen: die Bereichs-Grenze', () => {
  it('weist ein Ziel ausserhalb der Wurzel ab, statt es zu ueberspringen', async () => {
    const root = makeRoot();
    write(root, 'alpha.md', 'Notiz eins\n');
    await auswahl(root);
    // Die fremde Datei liegt in einem eigenen Temp-Ordner, nicht im Bereich.
    const fremd = makeRoot();
    const fremdDatei = write(fremd, 'fremd.md', 'Notiz auswaerts\n');

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(
      root,
      auftrag({ dateien: [{ pfad: fremdDatei, offsets: [0] }] }),
    );

    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: fremdDatei, grund: 'ausserhalb' }]);
    expect(ergebnis.geaendert).toEqual([]);
    expect(lies(fremdDatei)).toBe('Notiz auswaerts\n');
  });

  it('laesst sich von einem Praefix-Nachbarn nicht taeuschen', async () => {
    const root = makeRoot();
    write(root, 'alpha.md', 'Notiz eins\n');
    await auswahl(root);
    // Gleicher Anfang, anderer Ordner — der klassische Ausrutscher einer
    // Grenz-Pruefung ueber startsWith ohne Trenner.
    const nachbar = `${root}2`;
    fs.mkdirSync(nachbar, { recursive: true });
    tmpDirs.push(nachbar);
    const nachbarDatei = path.join(nachbar, 'alpha.md');
    fs.writeFileSync(nachbarDatei, 'Notiz nebenan\n', 'utf8');

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(
      root,
      auftrag({ dateien: [{ pfad: nachbarDatei, offsets: [0] }] }),
    );

    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: nachbarDatei, grund: 'ausserhalb' }]);
    expect(lies(nachbarDatei)).toBe('Notiz nebenan\n');
  });
});

describe('Bereichsweites Ersetzen: die Zwangs-Sicherung (E3)', () => {
  it('legt den Vor-Stand in die Historie, auch bei ABGESCHALTETER Historisierung', async () => {
    const root = makeRoot();
    const vorher = 'Notiz eins\nzweite Notiz\n';
    const ziel = write(root, 'alpha.md', vorher);
    const gefunden = await auswahl(root);
    expect(fs.existsSync(mddPfad(ziel))).toBe(false);

    // historieAn: false — der Werks-Zustand der Anwendung.
    const ersetzeImBereich = streckeFuer(root, { historieAn: false });
    await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    const behaelter = mddStore.parseContainer(lies(mddPfad(ziel)));
    expect(behaelter.ok).toBe(true);
    // Der Anker traegt den Stand VOR dem Ersetzen — daraus ist die Fassung
    // wiederherstellbar, und nur deshalb ist der Vorgang umkehrbar.
    expect(behaelter.container.history.anchors[0].text).toBe(vorher);
    expect(lies(ziel)).toBe('Merk eins\nzweite Merk\n');
  });

  it('schreibt die Datei NICHT, wenn die Sicherung fehlschlaegt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const root = makeRoot();
    const vorher = 'Notiz eins\n';
    const ziel = write(root, 'alpha.md', vorher);
    const gefunden = await auswahl(root);
    // Eine defekte Begleitdatei ist der reale Anlass: Die Historie setzt die
    // Protokollierung fuer dieses Dokument aus, statt sie zu ueberschreiben —
    // und damit gibt es keinen Ort, an dem der Vor-Stand landen koennte.
    fs.writeFileSync(mddPfad(ziel), 'kein Container, sondern Buchstabensalat', 'utf8');

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.geaendert).toEqual([]);
    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: ziel, grund: 'sicherung', detail: 'defekt' }]);
    expect(lies(ziel)).toBe(vorher);
  });

  it('haelt bei abgewiesener Sicherung auch dann an, wenn die Historie nur schweigt', async () => {
    const root = makeRoot();
    const vorher = 'Notiz eins\n';
    const ziel = write(root, 'alpha.md', vorher);
    const gefunden = await auswahl(root);

    // Eine Historie, die ohne Fehler nichts tut: Genau diesen Fall kann die
    // Strecke ohne Rueckmeldung nicht von Erfolg unterscheiden, und genau
    // dafuer sagt recordMddOnSave seit 4T-001524, ob es etwas getan hat.
    const ersetzeImBereich = streckeFuer(root, {
      recordMddOnSave: async () => ({ ok: false, grund: 'ausgesetzt' }),
    });
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.fehlgeschlagen).toEqual([
      { pfad: ziel, grund: 'sicherung', detail: 'ausgesetzt' },
    ]);
    expect(lies(ziel)).toBe(vorher);
  });

  it('protokolliert bei EINGESCHALTETER Historisierung zusaetzlich den Schritt', async () => {
    const root = makeRoot();
    const vorher = 'Notiz eins\n';
    const ziel = write(root, 'alpha.md', vorher);
    const gefunden = await auswahl(root);

    const ersetzeImBereich = streckeFuer(root, { historieAn: true });
    await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    const behaelter = mddStore.parseContainer(lies(mddPfad(ziel)));
    expect(behaelter.ok).toBe(true);
    expect(behaelter.container.history.anchors[0].text).toBe(vorher);
    // Ein Paket, nicht zwei: Die Sicherung vor dem Schreiben und der regulaere
    // Eintrag danach ergeben zusammen denselben Verlauf wie ein Speichern.
    expect(behaelter.container.history.packets).toHaveLength(1);
  });
});

describe('Bereichsweites Ersetzen: veraenderte und unerreichbare Dateien', () => {
  it('schreibt eine seit der Vorschau geaenderte Datei nicht, sondern meldet sie', async () => {
    const root = makeRoot();
    const ziel = write(root, 'alpha.md', 'Notiz eins\n');
    const gefunden = await auswahl(root);
    // Fremd-Aenderung zwischen Vorschau und Ausfuehrung.
    const dazwischen = 'Ganz andere Zeile, Notiz weiter hinten\n';
    fs.writeFileSync(ziel, dazwischen, 'utf8');

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.veraendert).toEqual([ziel]);
    expect(ergebnis.geaendert).toEqual([]);
    expect(lies(ziel)).toBe(dazwischen);
  });

  it('meldet eine offene Datei mit ungespeicherten Aenderungen eigens', async () => {
    const root = makeRoot();
    const ziel = write(root, 'alpha.md', 'Notiz eins\n');
    // Der Editor meldet den Puffer-Stand jedes geaenderten Reiters; die Suche
    // findet darin und nicht auf der Platte.
    setBufferOverlay(ziel, 'Notiz eins\nnoch nicht gespeicherte Notiz\n');
    const gefunden = await auswahl(root);
    expect(gefunden.get(ziel).offsets).toHaveLength(2);

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: ziel, grund: 'offen' }]);
    expect(lies(ziel)).toBe('Notiz eins\n');
  });

  it('ruehrt ein geteiltes Dokument nicht an', async () => {
    const root = makeRoot();
    const geschrieben = writePartLine('Notiz im Kopfteil\n', { index: 1, base: 'Doku' });
    expect(geschrieben.ok).toBe(true);
    const ziel = write(root, 'Doku.md', geschrieben.text);
    const gefunden = await auswahl(root);

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: ziel, grund: 'geteilt' }]);
    expect(lies(ziel)).toBe(geschrieben.text);
  });

  it('schreibt ohne Bezugs-Stand nicht', async () => {
    const root = makeRoot();
    const ziel = write(root, 'alpha.md', 'Notiz eins\n');
    const gefunden = await auswahl(root);
    // Die Suchleiste wurde geschlossen: Der Vorrat ist weg, und mit ihm der
    // Stand, in dem die Offsets gelten.
    gibBereichsVorratFrei(root);

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: ziel, grund: 'keinVorrat' }]);
    expect(lies(ziel)).toBe('Notiz eins\n');
  });
});

describe('Bereichsweites Ersetzen: Datei-Form und Leerlauf', () => {
  it('erhaelt BOM und Windows-Zeilenenden', async () => {
    const root = makeRoot();
    const vorher = '﻿Notiz eins\r\nzweite Notiz\r\n';
    const ziel = write(root, 'alpha.md', vorher);
    const gefunden = await auswahl(root);

    const ersetzeImBereich = streckeFuer(root);
    await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(lies(ziel)).toBe('﻿Merk eins\r\nzweite Merk\r\n');
  });

  it('schreibt gar nicht, wenn das Ergebnis dem Bestand gleicht', async () => {
    const root = makeRoot();
    const vorher = 'Notiz eins\n';
    const ziel = write(root, 'alpha.md', vorher);
    const gefunden = await auswahl(root);

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(
      root,
      auftrag({ ersetzung: 'Notiz', dateien: [...gefunden.values()] }),
    );

    expect(ergebnis.geaendert).toEqual([]);
    expect(ergebnis.fehlgeschlagen).toEqual([]);
    expect(lies(ziel)).toBe(vorher);
    // Die fehlende Begleitdatei ist der Beleg: Waere der Schreibweg betreten
    // worden, haette die Zwangs-Sicherung sie angelegt.
    expect(fs.existsSync(mddPfad(ziel))).toBe(false);
  });

  it('meldet ein unbrauchbares Muster fuer jede angefragte Datei', async () => {
    const root = makeRoot();
    const ziel = write(root, 'alpha.md', 'Notiz eins\n');

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, {
      muster: '(unvollstaendig',
      flags: 'gm',
      ersetzung: 'Merk',
      dateien: [{ pfad: ziel, offsets: [0] }],
    });

    expect(ergebnis.fehlgeschlagen).toHaveLength(1);
    expect(ergebnis.fehlgeschlagen[0].grund).toBe('muster');
    expect(lies(ziel)).toBe('Notiz eins\n');
  });

  it('weist einen Offset ab, an dem kein Fund steht', async () => {
    const root = makeRoot();
    const ziel = write(root, 'alpha.md', 'Notiz eins\n');
    await auswahl(root);

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(
      root,
      // Offset 3 liegt mitten im Wort und ist kein Treffer-Beginn.
      auftrag({ dateien: [{ pfad: ziel, offsets: [3] }] }),
    );

    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: ziel, grund: 'offsetUngueltig' }]);
    expect(lies(ziel)).toBe('Notiz eins\n');
  });
});

describe('Bereichsweites Ersetzen: die reale Konstellation', () => {
  // Der Fall, um den es dem Epic geht: mehrere Dateien, abgeschaltete
  // Historisierung, und eine Datei, deren Schreibvorgang scheitert. Er haelt
  // alle drei Zusicherungen zugleich fest — der Lauf geht weiter, der
  // Fehlschlag erscheint im Ergebnis, und die gescheiterte Datei bleibt
  // unveraendert.
  it('fuehrt den Lauf fort, wenn das Schreiben einer Datei fehlschlaegt', async () => {
    const root = makeRoot();
    const alpha = write(root, 'alpha.md', 'Notiz eins\n');
    const beta = write(root, 'beta.md', 'zweite Notiz\n');
    const gamma = write(root, 'gamma.md', 'dritte Notiz\n');
    const gefunden = await auswahl(root);

    // Der Schreibweg ersetzt ueber eine Schattenkopie samt Umbenennen; hier
    // scheitert genau das Umbenennen der einen Datei — ein realer Fall auf
    // Netz-Freigaben und bei Virenscannern. ENOSPC wird nicht wiederholt.
    const echtesUmbenennen = fsp.rename;
    vi.spyOn(fsp, 'rename').mockImplementation(async (von, nach) => {
      if (String(nach).endsWith(`${path.sep}gamma.md`)) {
        const fehler = new Error('kein Platz');
        fehler.code = 'ENOSPC';
        throw fehler;
      }
      return echtesUmbenennen(von, nach);
    });

    const ersetzeImBereich = streckeFuer(root, { historieAn: false });
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.geaendert).toEqual(
      expect.arrayContaining([
        { pfad: alpha, anzahl: 1 },
        { pfad: beta, anzahl: 1 },
      ]),
    );
    expect(ergebnis.geaendert).toHaveLength(2);
    expect(ergebnis.fehlgeschlagen).toHaveLength(1);
    expect(ergebnis.fehlgeschlagen[0].pfad).toBe(gamma);
    expect(ergebnis.fehlgeschlagen[0].grund).toBe('schreiben');

    expect(lies(alpha)).toBe('Merk eins\n');
    expect(lies(beta)).toBe('zweite Merk\n');
    expect(lies(gamma)).toBe('dritte Notiz\n');
    // Auch die beiden gelungenen Dateien tragen ihren Vor-Stand — bei
    // abgeschalteter Historisierung.
    for (const [pfad, vorher] of [
      [alpha, 'Notiz eins\n'],
      [beta, 'zweite Notiz\n'],
    ]) {
      const behaelter = mddStore.parseContainer(lies(mddPfad(pfad)));
      expect(behaelter.ok).toBe(true);
      expect(behaelter.container.history.anchors[0].text).toBe(vorher);
    }
  });
});

// 4T-002878 (Epic 3E-000451): Reihe, Vergleich und erneuter Versuch über den
// Schreib-Baustein. Der Einschub kommt über die Zwangs-Sicherung, die der
// Baustein unmittelbar vor dem Schreiben ruft.
describe('Bereichsweites Ersetzen: Reihe und erneuter Versuch (4T-002878)', () => {
  const { setzeSperrFassung } = require('../../src/main/documents/schreib-reihe.js');
  afterEach(() => setzeSperrFassung(null));

  it('meldet eine Datei nach dem dritten Zusammenstoß als verändert und schreibt sie nicht', async () => {
    const root = makeRoot();
    const vorher = 'Notiz eins\n';
    const fremd = 'Notiz eins\nFremder Absatz\n';
    const ziel = write(root, 'alpha.md', vorher);
    const gefunden = await auswahl(root);

    // Jede Sicherung schiebt eine fremde Änderung ein; jedes Lesen der Strecke
    // findet wieder den Stand der Suche vor. So bleibt die Ersetzung bei jedem
    // Versuch anwendbar, und erst die Grenze der Versuche beendet den Lauf.
    const spur = { sicherungen: 0, lesen: 0 };
    const echtesLesen = fsp.readFile;
    vi.spyOn(fsp, 'readFile').mockImplementation(async (p, ...rest) => {
      if (path.resolve(String(p)) === path.resolve(ziel)) {
        spur.lesen += 1;
        fs.writeFileSync(ziel, vorher, 'utf8');
      }
      return echtesLesen(p, ...rest);
    });
    const ersetzeImBereich = streckeFuer(root, {
      recordMddOnSave: async () => {
        spur.sicherungen += 1;
        fs.writeFileSync(ziel, fremd, 'utf8');
        return { ok: true };
      },
    });
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis).toEqual({ geaendert: [], fehlgeschlagen: [], veraendert: [ziel] });
    expect(spur).toEqual({ sicherungen: 3, lesen: 3 });
    expect(lies(ziel)).toBe(fremd);
  });

  it('meldet eine belegte Datei mit Grund und schreibt die übrigen', async () => {
    const root = makeRoot();
    const alpha = write(root, 'alpha.md', 'Notiz eins\n');
    const beta = write(root, 'beta.md', 'zweite Notiz\n');
    const gamma = write(root, 'gamma.md', 'dritte Notiz\n');
    const gefunden = await auswahl(root);
    setzeSperrFassung({
      nimmSperren: async (pfade) =>
        path.basename(pfade[0]) === 'beta.md'
          ? { ok: false, reason: 'busy' }
          : { ok: true, freigeben: () => {} },
    });

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: beta, grund: 'belegt' }]);
    expect(ergebnis.geaendert).toEqual(
      expect.arrayContaining([
        { pfad: alpha, anzahl: 1 },
        { pfad: gamma, anzahl: 1 },
      ]),
    );
    expect(ergebnis.geaendert).toHaveLength(2);
    expect(ergebnis.veraendert).toEqual([]);
    expect(lies(beta)).toBe('zweite Notiz\n');
    // Die Sperre greift vor der Sicherung: Die belegte Datei bekommt keine.
    expect(fs.existsSync(mddPfad(beta))).toBe(false);
    expect(lies(alpha)).toBe('Merk eins\n');
    expect(lies(gamma)).toBe('dritte Merk\n');
  });
});

// 4T-002003 (Epic 3E-000307): Ein Ziel darf je Fundstelle einen eigenen Text
// tragen (`ersetzungen`). Die Strecke dedupliziert und sortiert die Offsets
// eines Ziels; die Fälle hier belegen, dass die Zuordnung Offset -> Text das
// übersteht — beim Zusammenfassen desselben Pfads, beim Verwerfen ungültiger
// Offsets und bei unsortierter Eingabe.
describe('Bereichsweites Ersetzen: Text je Fundstelle (4T-002003)', () => {
  const MUSTER = '(?<!@)@\\{[^{}\\n]*\\}';
  const lauf = (dateien) => ({
    muster: MUSTER,
    flags: 'g',
    ersetzung: '',
    regexModus: false,
    dateien,
  });

  it('setzt je Fundstelle ihren Text ein, auch unsortiert und über zwei Einträge desselben Pfads', async () => {
    const root = makeRoot();
    const vorher = 'A @{K: 1}\nB @{K: 2}\nC @{K: 3}\n';
    const ziel = write(root, 'alpha.md', vorher);
    const offsets = [...(await auswahl(root, MUSTER, 'g')).get(ziel).offsets];
    expect(offsets).toHaveLength(3);

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(
      root,
      lauf([
        {
          pfad: ziel,
          offsets: [offsets[2], -1, offsets[0]],
          ersetzungen: ['@{K: drei}', 'weg', '@{K: eins}'],
        },
        { pfad: ziel, offsets: [offsets[1]], ersetzungen: ['@{K: zwei}'] },
      ]),
    );

    expect(ergebnis).toEqual({
      geaendert: [{ pfad: ziel, anzahl: 3 }],
      fehlgeschlagen: [],
      veraendert: [],
    });
    expect(lies(ziel)).toBe('A @{K: eins}\nB @{K: zwei}\nC @{K: drei}\n');
    const behaelter = mddStore.parseContainer(lies(mddPfad(ziel)));
    expect(behaelter.container.history.anchors[0].text).toBe(vorher);
  });

  it('weist einen mehrdeutigen Auftrag je Datei ab und schreibt dort nichts', async () => {
    const root = makeRoot();
    const alpha = write(root, 'alpha.md', 'A @{K: 1}\n');
    const beta = write(root, 'beta.md', 'B @{K: 2}\n');
    const gamma = write(root, 'gamma.md', 'C @{K: 3}\n');
    const gefunden = await auswahl(root, MUSTER, 'g');
    const o = (p) => gefunden.get(p).offsets[0];

    const ersetzeImBereich = streckeFuer(root);
    const ergebnis = await ersetzeImBereich(
      root,
      lauf([
        // Länge passt nicht zu den Offsets.
        { pfad: alpha, offsets: [o(alpha)], ersetzungen: ['x', 'y'] },
        // Derselbe Pfad einmal mit, einmal ohne Texte.
        { pfad: beta, offsets: [o(beta)], ersetzungen: ['@{K: zwei}'] },
        { pfad: beta, offsets: [o(beta)] },
        // Gültig: belegt, dass der Lauf weitergeht.
        { pfad: gamma, offsets: [o(gamma)], ersetzungen: ['@{K: drei}'] },
      ]),
    );

    expect(ergebnis.geaendert).toEqual([{ pfad: gamma, anzahl: 1 }]);
    expect(ergebnis.fehlgeschlagen).toEqual([
      { pfad: alpha, grund: 'offsetUngueltig' },
      { pfad: beta, grund: 'offsetUngueltig' },
    ]);
    expect(lies(alpha)).toBe('A @{K: 1}\n');
    expect(lies(beta)).toBe('B @{K: 2}\n');
    expect(lies(gamma)).toBe('C @{K: drei}\n');
  });
});

// 4T-002310 (Epic 3E-000263): Der Schutz der Definition je Datei. Eine Datei,
// deren Ersetzung die Definition einer Tabelle ändern würde, wird übersprungen
// und mit Grund gemeldet; die übrigen Dateien des Laufs werden geschrieben.
// 4T-002878: Der Schutz hängt seither am Schreib-Baustein
// (`setzeDefinitionsPruefung`, 4T-002906) und nicht mehr an der Strecke.
describe('Bereichsweites Ersetzen: Schutz der Definition (4T-002310)', () => {
  const { setzeDefinitionsPruefung } = require('../../src/main/documents/schreib-reihe.js');
  afterEach(() => setzeDefinitionsPruefung(null));

  const tabelle = (label) =>
    `---\ndb-table:\n  fields:\n    - name: titel\n      label: ${label}\n---\n\n# Bücher\n\nNotiz im Text.\n`;

  function streckeMitSchutz(root, rolleDarf) {
    const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');
    const aufrufe = [];
    const definitionsSchutz = erzeugeDefinitionsSchutz({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: root } }),
      rechteFuer: async (wurzel, optionen) => {
        aufrufe.push({ wurzel, optionen });
        const satz = { create: true, update: true, delete: true, define: rolleDarf };
        return { status: 'ready', rolle: 'assistant', rechte: { Bücher: satz } };
      },
      erweiterungAktiv: () => true,
    });
    setzeDefinitionsPruefung(definitionsSchutz);
    const historie = historieFuer(root, false);
    const { ersetzeImBereich } = createAreaReplace({
      resolveHistoryFor: historie.resolveHistoryFor,
      recordMddOnSave: historie.recordMddOnSave,
    });
    return { ersetzeImBereich, aufrufe };
  }

  it('überspringt eine Tabellen-Datei, deren Definition sich ändern würde, und meldet sie (4T-002310)', async () => {
    const root = makeRoot();
    const buecher = write(root, 'Bücher.md', tabelle('Notiz'));
    const notiz = write(root, 'notiz.md', 'Eine Notiz\n');
    const gefunden = await auswahl(root);

    const { ersetzeImBereich, aufrufe } = streckeMitSchutz(root, false);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));

    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: buecher, grund: 'defineNichtErlaubt' }]);
    expect(ergebnis.geaendert).toEqual([{ pfad: notiz, anzahl: 1 }]);
    expect(lies(buecher)).toBe(tabelle('Notiz'));
    expect(fs.existsSync(mddPfad(buecher))).toBe(false);
    expect(lies(notiz)).toBe('Eine Merk\n');
    expect(aufrufe).toHaveLength(1);
  });

  it('ersetzt im Prosa-Teil einer Tabellen-Datei und mit define auch in der Definition (4T-002310)', async () => {
    const root = makeRoot();
    const buecher = write(root, 'Bücher.md', tabelle('Titel'));
    const gefunden = await auswahl(root);
    const ohne = streckeMitSchutz(root, false);
    const ergebnis = await ohne.ersetzeImBereich(
      root,
      auftrag({ dateien: [...gefunden.values()] }),
    );
    expect(ergebnis.geaendert).toEqual([{ pfad: buecher, anzahl: 1 }]);
    expect(lies(buecher)).toBe(tabelle('Titel').replace('Notiz im', 'Merk im'));
    expect(ohne.aufrufe).toHaveLength(0);

    const root2 = makeRoot();
    const zweite = write(root2, 'Bücher.md', tabelle('Notiz'));
    const mit = streckeMitSchutz(root2, true);
    const lauf2 = await mit.ersetzeImBereich(
      root2,
      auftrag({ dateien: [...(await auswahl(root2)).values()] }),
    );
    expect(lauf2.geaendert).toEqual([{ pfad: zweite, anzahl: 2 }]);
  });

  it('gibt dem Schutz die Wurzel des Laufs mit, nicht die des innersten Bereichs (4T-002878)', async () => {
    const root = makeRoot();
    write(root, 'notiz.md', 'Eine Notiz\n');
    const gefunden = await auswahl(root);
    const wurzeln = [];
    // 4T-002946 (Weg W19): Die Zwangs-Sicherung schreibt die Begleitdatei über
    // den Baustein, der Schutz wird auch für sie gefragt; gezählt wird hier nur
    // das Dokument.
    setzeDefinitionsPruefung((frage) => {
      if (frage.pfad.endsWith('.md')) wurzeln.push(frage.bereichsWurzel);
      return { abgewiesen: false };
    });
    const historie = historieFuer(root, false);
    const { ersetzeImBereich } = createAreaReplace({
      resolveHistoryFor: historie.resolveHistoryFor,
      recordMddOnSave: historie.recordMddOnSave,
    });
    await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));
    expect(wurzeln).toEqual([root]);
  });
});

// 4T-002539 (Epic 3E-000267, F2 A; AK6): Dieser Weg kann nicht je Datei fragen.
// Eine Ersetzung, die vorhandene Daten einer Tabelle verschöbe, wird nicht
// ausgeführt und mit eigenem Grund gemeldet; eine, die nichts verschiebt, wird
// geschrieben und bekommt ihren Beleg über denselben Erzeuger wie das Speichern.
describe('Bereichsweites Ersetzen: verschiebende Änderung der Definition (4T-002539)', () => {
  const tabelle = (form) =>
    `---\ndb-table:\n${form}  fields:\n    - name: Notiz\n    - name: titel\n---\n\n# Bücher\n`;

  function streckeMitRueckfrage(root) {
    const {
      erzeugeDefinitionsRueckfrage,
    } = require('../../src/main/database/definitions-rueckfrage.js');
    const {
      erzeugeDefinitionsBelegBeimSpeichern,
    } = require('../../src/main/database/definitions-beleg.js');
    const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
    const fragen = [];
    const historie = historieFuer(root, false);
    const { ersetzeImBereich } = createAreaReplace({
      resolveHistoryFor: historie.resolveHistoryFor,
      recordMddOnSave: historie.recordMddOnSave,
      definitionsRueckfrage: erzeugeDefinitionsRueckfrage({
        tabellenSicht: () => ({ status: 'ready', sicht: null, meta: { wurzel: root } }),
        erweiterungAktiv: () => true,
        frage: async (_f, optionen) => {
          fragen.push(optionen);
          return { response: 0 };
        },
        t: (_f, key) => key,
      }),
      definitionsBeleg: erzeugeDefinitionsBelegBeimSpeichern({
        tabellenSicht: () => ({ status: 'ready', meta: { wurzel: root } }),
        sperrVerwaltung: erzeugeSperrVerwaltung({ leseKonfig: async () => undefined }),
        erweiterungAktiv: () => true,
        jetzt: () => '2026-11-06T10:00:00Z',
        herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
      }),
    });
    return { ersetzeImBereich, fragen };
  }

  function definitionsBelege(datei) {
    const beleg = datei.replace(/\.md$/, '.mddl');
    return fs.existsSync(beleg) ? (lies(beleg).match(/kind="definition"/g) || []).length : 0;
  }

  it('führt ein Umbenennen in der Kartei-Form unter «Nicht ersetzt» und schreibt nichts', async () => {
    const root = makeRoot();
    const kartei = write(root, 'Bücher.md', tabelle('  storage: cards\n'));
    const notiz = write(root, 'notiz.md', 'Eine Notiz\n');
    const gefunden = await auswahl(root);
    const { ersetzeImBereich, fragen } = streckeMitRueckfrage(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));
    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: kartei, grund: 'definitionVerschiebend' }]);
    expect(ergebnis.geaendert).toEqual([{ pfad: notiz, anzahl: 1 }]);
    expect(lies(kartei)).toBe(tabelle('  storage: cards\n'));
    expect(fs.existsSync(mddPfad(kartei))).toBe(false);
    expect(definitionsBelege(kartei)).toBe(0);
    expect(fragen).toEqual([]);
  });

  // 4T-002638 (Nachbesserung): Der Wechsel der Ablage-Form bekommt einen eigenen
  // Grund; zusammen mit einer verschiebenden Änderung gilt deren Grund.
  it('führt einen Wechsel der Ablage-Form mit eigenem Grund unter «Nicht ersetzt»', async () => {
    const root = makeRoot();
    const kartei = write(root, 'Bücher.md', tabelle('  storage: cards\n'));
    const gefunden = await auswahl(root, 'cards');
    const { ersetzeImBereich, fragen } = streckeMitRueckfrage(root);
    const ergebnis = await ersetzeImBereich(
      root,
      auftrag({ muster: 'cards', ersetzung: 'table', dateien: [...gefunden.values()] }),
    );
    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: kartei, grund: 'definitionAblageForm' }]);
    expect(lies(kartei)).toBe(tabelle('  storage: cards\n'));
    expect(definitionsBelege(kartei)).toBe(0);
    expect(fragen).toEqual([]);
  });

  it('Wechsel der Ablage-Form und verschiebende Änderung zugleich: Grund der Verschiebung', async () => {
    const root = makeRoot();
    const kartei = write(root, 'Bücher.md', tabelle('  storage: cards\n'));
    const gefunden = await auswahl(root, 'cards|Notiz');
    const { ersetzeImBereich } = streckeMitRueckfrage(root);
    const ergebnis = await ersetzeImBereich(
      root,
      auftrag({ muster: 'cards|Notiz', ersetzung: 'table', dateien: [...gefunden.values()] }),
    );
    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: kartei, grund: 'definitionVerschiebend' }]);
    expect(lies(kartei)).toBe(tabelle('  storage: cards\n'));
  });

  it('führt ein Umbenennen an derselben Stelle der Tabellen-Form aus und belegt es', async () => {
    const root = makeRoot();
    const buecher = write(root, 'Bücher.md', tabelle(''));
    const gefunden = await auswahl(root);
    const { ersetzeImBereich, fragen } = streckeMitRueckfrage(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));
    expect(ergebnis.geaendert).toEqual([{ pfad: buecher, anzahl: 1 }]);
    // Teil B (E-F): Die Ersetzung trägt ihren Schema-Schritt ein; der Beleg nennt ihn.
    expect(lies(buecher)).toBe(
      '---\ndb-table:\n  fields:\n    - name: Merk\n    - name: titel\n' +
        '  schemaSteps:\n    - n: 1\n      op: renameField\n      from: Notiz\n      to: Merk\n' +
        '---\n\n# Bücher\n',
    );
    expect(definitionsBelege(buecher)).toBe(1);
    expect(lies(buecher.replace(/\.md$/, '.mddl'))).toContain('step="1"');
    // N4: Art und Feld wie auf dem geführten Weg, beim Umbenennen mit neuem Namen.
    expect(lies(buecher.replace(/\.md$/, '.mddl'))).toContain(
      'action="renameField" field="Notiz" newName="Merk"',
    );
    expect(fragen).toEqual([]);
  });

  it('N4: belegt eine im Bereich gesetzte Pflicht-Angabe mit der Zahl der regelwidrigen Datensätze', async () => {
    const root = makeRoot();
    const text =
      '---\ndb-table:\n  lastId: 2\n  fields:\n    - name: a\n    - name: b\n---\n\n' +
      '```perspective-records\n|- id="r-00001"\n| x\n| \n|- id="r-00002"\n| y\n| z\n```\n';
    const datei = write(root, 'T.md', text);
    const gefunden = await auswahl(root, '- name: b', 'gm');
    const { ersetzeImBereich, fragen } = streckeMitRueckfrage(root);
    const ergebnis = await ersetzeImBereich(
      root,
      auftrag({
        muster: '- name: b',
        ersetzung: '- name: b\n      required: true',
        dateien: [...gefunden.values()],
      }),
    );
    expect(ergebnis.geaendert).toEqual([{ pfad: datei, anzahl: 1 }]);
    expect(lies(datei)).toContain('      op: setRequired\n      field: b\n');
    const beleg = lies(datei.replace(/\.md$/, '.mddl'));
    expect(beleg).toContain('action="setRequired" field="b"');
    expect(beleg).toContain('nonCompliant="1"');
    expect(fragen).toEqual([]);
  });

  // Nacharbeit Zweitblick 3E-000267 (Runde 1): Lässt sich kein Schema-Schritt
  // eintragen, wird ohne Schritt geschrieben, und die Zeile unter «Geändert» sagt es.
  it('meldet unter «Geändert», wenn die Definition ohne Schema-Schritt geschrieben wurde', async () => {
    const root = makeRoot();
    const text = tabelle('  schemaSteps: kaputt\n');
    const datei = write(root, 'Bücher.md', text);
    const gefunden = await auswahl(root);
    const { ersetzeImBereich, fragen } = streckeMitRueckfrage(root);
    const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));
    expect(ergebnis.geaendert).toEqual([{ pfad: datei, anzahl: 1, ohneSchritt: true }]);
    expect(lies(datei)).toBe(text.replace('name: Notiz', 'name: Merk'));
    expect(fragen).toEqual([]);
  });

  it('führt eine Ersetzung unter «Nicht ersetzt», die in der Tabellen-Form die Reihenfolge ändert', async () => {
    const root = makeRoot();
    const text = '---\ndb-table:\n  fields:\n    - name: a\n    - name: b\n---\n\n# T\n';
    const datei = write(root, 'T.md', text);
    const gefunden = await auswahl(root, 'name: a\n    - name: b', 'gm');
    const { ersetzeImBereich } = streckeMitRueckfrage(root);
    const ergebnis = await ersetzeImBereich(
      root,
      auftrag({
        muster: 'name: a\n    - name: b',
        ersetzung: 'name: b\n    - name: a',
        dateien: [...gefunden.values()],
      }),
    );
    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: datei, grund: 'definitionVerschiebend' }]);
    expect(lies(datei)).toBe(text);
  });

  // Zug 3E-000406, Nachzug auf 1.164.0: Rückfrage und Beleg in der Anordnung des
  // Programms. Seit dem Release schreibt die Strecke über den Schreib-Baustein,
  // und der Schutz der Definition hängt dort (`setzeDefinitionsPruefung`, wie in
  // wiring.js). Die Fälle darüber prüfen je eine Hälfte: den Schutz ohne
  // Rückfrage und Beleg, Rückfrage und Beleg ohne eingehängten Schutz. Hier
  // laufen alle drei zusammen, am echten Baustein und an echten Dateien;
  // nachgebaut ist allein die Rechte-Funktion des Schutzes.
  describe('mit dem Schutz der Definition am Schreib-Baustein (Zug 3E-000406, Nachzug 1.164.0)', () => {
    const { setzeDefinitionsPruefung } = require('../../src/main/documents/schreib-reihe.js');
    const {
      erzeugeDefinitionsSchutz,
      mitBereichsWurzel,
    } = require('../../src/main/database/definitions-schutz.js');
    afterEach(() => setzeDefinitionsPruefung(null));

    // Hängt den echten Schutz ein wie die Verdrahtung. `gefragt` nennt je Urteil
    // die Datei, zu der der Baustein den Schutz gefragt hat.
    function haengeSchutzEin(root, define) {
      const gefragt = [];
      const schutz = erzeugeDefinitionsSchutz({
        tabellenSicht: () => ({ status: 'ready', meta: { wurzel: root } }),
        rechteFuer: async () => ({
          status: 'ready',
          rolle: 'assistant',
          rechte: { Bücher: { create: true, update: true, delete: true, define } },
        }),
        erweiterungAktiv: () => true,
      });
      const mitWurzel = mitBereichsWurzel(schutz, () => [root]);
      setzeDefinitionsPruefung((frage) => {
        gefragt.push(path.basename(frage.pfad));
        return mitWurzel(frage);
      });
      return gefragt;
    }

    const urteileZu = (gefragt, name) => gefragt.filter((n) => n === name).length;

    it('hält eine verschiebende Ersetzung an: Fehler-Zeile, nichts geschrieben, kein Beleg', async () => {
      const root = makeRoot();
      const kartei = write(root, 'Bücher.md', tabelle('  storage: cards\n'));
      const notiz = write(root, 'notiz.md', 'Eine Notiz\n');
      const gefunden = await auswahl(root);
      const gefragt = haengeSchutzEin(root, true);
      const { ersetzeImBereich, fragen } = streckeMitRueckfrage(root);
      const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));
      expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: kartei, grund: 'definitionVerschiebend' }]);
      expect(ergebnis.geaendert).toEqual([{ pfad: notiz, anzahl: 1 }]);
      expect(lies(kartei)).toBe(tabelle('  storage: cards\n'));
      expect(fs.existsSync(mddPfad(kartei))).toBe(false);
      expect(definitionsBelege(kartei)).toBe(0);
      expect(fragen).toEqual([]);
      // Der Schutz hat die Tabellen-Datei genau einmal beurteilt, vorab und mit
      // «erlaubt»: Der Grund der Zeile stammt von der Rückfrage. Die Nachbar-Datei
      // desselben Laufs ging über den Baustein, der ihn dabei gefragt hat.
      expect(urteileZu(gefragt, 'Bücher.md')).toBe(1);
      expect(urteileZu(gefragt, 'notiz.md')).toBe(1);
    });

    it('schreibt eine nicht verschiebende Ersetzung über den Baustein und belegt sie genau einmal', async () => {
      const root = makeRoot();
      const buecher = write(root, 'Bücher.md', tabelle(''));
      const gefunden = await auswahl(root);
      const gefragt = haengeSchutzEin(root, true);
      const { ersetzeImBereich } = streckeMitRueckfrage(root);
      const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));
      expect(ergebnis.geaendert).toEqual([{ pfad: buecher, anzahl: 1 }]);
      expect(ergebnis.fehlgeschlagen).toEqual([]);
      expect(lies(buecher)).toContain('    - name: Merk\n    - name: titel\n  schemaSteps:\n');
      // Geschrieben hat der Baustein nach dem Urteil des eingehängten Schutzes.
      expect(urteileZu(gefragt, 'Bücher.md')).toBe(1);
      expect(definitionsBelege(buecher)).toBe(1);
      expect(lies(buecher.replace(/\.md$/, '.mddl'))).toContain(
        'action="renameField" field="Notiz" newName="Merk"',
      );
    });

    // Gegenstück zu beiden Fällen: Weist der Schutz am Baustein ab, gilt sein
    // Grund vor dem der Rückfrage, und ohne Schreiben entsteht kein Beleg.
    it.each([
      ['verschiebend (Kartei-Form)', '  storage: cards\n'],
      ['nicht verschiebend (Tabellen-Form)', ''],
    ])(
      'ohne die Erlaubnis define, %s: Grund des Schutzes, nichts geschrieben, kein Beleg',
      async (_name, form) => {
        const root = makeRoot();
        const buecher = write(root, 'Bücher.md', tabelle(form));
        const gefunden = await auswahl(root);
        haengeSchutzEin(root, false);
        const { ersetzeImBereich } = streckeMitRueckfrage(root);
        const ergebnis = await ersetzeImBereich(root, auftrag({ dateien: [...gefunden.values()] }));
        expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: buecher, grund: 'defineNichtErlaubt' }]);
        expect(ergebnis.geaendert).toEqual([]);
        expect(lies(buecher)).toBe(tabelle(form));
        expect(fs.existsSync(mddPfad(buecher))).toBe(false);
        expect(definitionsBelege(buecher)).toBe(0);
      },
    );
  });
});
