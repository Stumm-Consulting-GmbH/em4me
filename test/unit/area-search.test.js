// 4T-000615 (Epic 3E-000116): Unit-Tests des Bereichs-Suchraums im Hauptprozess.
// Fixture-Verzeichnis mit Markdown-Dateien, Erwartungswerte von Hand am
// Fixture nachgerechnet. Setup-Muster wie area-stats.test.js (Temp-
// Verzeichnis je Fall, Aufraeumen im afterEach).
import { describe, it, expect, afterEach, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  konfiguriereBereichsSuche,
  sucheImBereich,
  bereichsTexte,
  suchStandFuer,
  gibBereichsVorratFrei,
  CACHE_SCHEMA_VERSION,
} from '../../src/main/area/area-search.js';
import { registerIndexViewsIpc } from '../../src/main/ipc/index-views.js';
import { createRequire } from 'node:module';

// 4T-000949: Die Puffer-Schicht wird ueber DIESELBE Modul-Instanz gesetzt, die
// area-search.js benutzt. Vitest fuehrt fuer 'import' und 'require' getrennte
// Instanzen desselben Moduls; ein Overlay, das ueber den ESM-Import gesetzt
// wird, saehe das Modul unter Test nicht. Im Hauptprozess gibt es nur den
// CommonJS-Cache und damit eine Instanz — diese Naht ist reine Testumgebung.
const { setBufferOverlay, clearAllBufferOverlays } = createRequire(import.meta.url)(
  '../../src/main/backlinks.js',
);

let tmpDirs = [];

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-suche-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

// Legt einen Bereich mit vier Markdown-Dateien plus Ablenkung an.
function fixture() {
  const root = makeRoot();
  write(root, 'alpha.md', 'Erste Zeile mit Treffer\nzweite Zeile ohne\ndritte mit Treffer hier');
  write(root, 'unter/beta.md', 'nur eine Zeile mit Treffer');
  write(root, 'unter/gamma.md', 'keine Fundstelle in dieser Datei');
  write(root, 'zeta.md', 'Treffer ganz am Anfang');
  // Ablenkung: Nicht-Markdown und ignorierter Ordner duerfen nicht erscheinen.
  write(root, 'notiz.txt', 'Treffer in einer Textdatei');
  write(root, 'node_modules/paket.md', 'Treffer in node_modules');
  write(root, '.versteckt/geheim.md', 'Treffer im Punkt-Ordner');
  return root;
}

function cacheDirFuer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-suche-cache-'));
  tmpDirs.push(dir);
  return dir;
}

async function suche(root, optionen = {}) {
  return sucheImBereich(root, { muster: 'Treffer', flags: 'gm', generation: 1, ...optionen });
}

afterEach(() => {
  clearAllBufferOverlays();
  gibBereichsVorratFrei();
  konfiguriereBereichsSuche({});
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* Aufraeumen ist bestes Bemuehen */
    }
  }
  tmpDirs = [];
});

describe('Bereichs-Suchraum', () => {
  it('findet Treffer ueber mehrere Dateien, nach Datei gruppiert', async () => {
    const root = fixture();
    const res = await suche(root);
    // alpha.md 2, unter/beta.md 1, zeta.md 1 = 4 Treffer in 3 Gruppen.
    expect(res.treffer).toHaveLength(4);
    expect(res.gruppen).toHaveLength(3);
    expect(res.gruppen.map((g) => g.gruppe)).toEqual(['alpha.md', 'unter/beta.md', 'zeta.md']);
    expect(res.gruppen.map((g) => g.anzahl)).toEqual([2, 1, 1]);
  });

  it('uebergeht Nicht-Markdown, node_modules und Punkt-Ordner', async () => {
    const root = fixture();
    const res = await suche(root);
    const gruppen = res.gruppen.map((g) => g.gruppe);
    expect(gruppen.some((g) => g.includes('node_modules'))).toBe(false);
    expect(gruppen.some((g) => g.includes('.versteckt'))).toBe(false);
    expect(gruppen.some((g) => g.endsWith('.txt'))).toBe(false);
  });

  it('liefert Zeile, Spalte, Ausschnitt und den absoluten Pfad als Sprung-Kennung', async () => {
    const root = fixture();
    const res = await suche(root);
    const zweiter = res.treffer.find((t) => t.gruppe === 'alpha.md' && t.sprung.zeile === 2);
    expect(zweiter).toBeTruthy();
    // 'dritte mit ' sind elf Zeichen, der Fund beginnt also an Spalte 11.
    expect(zweiter.sprung.spalte).toBe(11);
    expect(zweiter.sprung.kennung).toBe(path.join(root, 'alpha.md'));
    expect(zweiter.ausschnitt).toContain('Treffer');
    // Die Offsets zeigen auf den Fund INNERHALB des Ausschnitts.
    expect(zweiter.ausschnitt.slice(zweiter.von, zweiter.bis)).toBe('Treffer');
  });

  it('nutzt den wurzel-relativen Pfad ohne Endung als Anzeige-Titel', async () => {
    const root = fixture();
    const res = await suche(root);
    const gruppe = res.gruppen.find((g) => g.gruppe === 'unter/beta.md');
    expect(gruppe.titel).toBe('unter/beta');
  });

  it('stellt die offene Datei mit ihrem Editor-Stand an die erste Stelle', async () => {
    const root = fixture();
    const res = await suche(root, {
      aktiv: { pfad: path.join(root, 'unter/beta.md'), text: 'Treffer, Treffer und Treffer' },
    });
    // Die offene Datei steht vorn, ihr Platten-Stand (ein Treffer) ist durch
    // den Editor-Stand (drei Treffer) ersetzt.
    expect(res.gruppen.map((g) => g.gruppe)).toEqual(['unter/beta.md', 'alpha.md', 'zeta.md']);
    expect(res.gruppen[0].anzahl).toBe(3);
    expect(res.treffer).toHaveLength(6);
    expect(res.treffer[0].gruppe).toBe('unter/beta.md');
  });

  it('nimmt die offene Datei nur einmal auf, nie doppelt', async () => {
    const root = fixture();
    const res = await suche(root, {
      aktiv: { pfad: path.join(root, 'alpha.md'), text: 'genau ein Treffer' },
    });
    const alpha = res.gruppen.filter((g) => g.gruppe === 'alpha.md');
    expect(alpha).toHaveLength(1);
    expect(alpha[0].anzahl).toBe(1);
  });

  it('laesst die Anker-Datei die Liste anfuehren, auch wenn eine andere offen ist', async () => {
    const root = fixture();
    // Die Suche wurde in zeta.md geoeffnet (Anker), der Anwender ist danach
    // in alpha.md gesprungen (aktiv). Die Reihenfolge muss beim Anker bleiben,
    // sonst zaehlt der Zaehler nur innerhalb der angesprungenen Datei.
    const res = await suche(root, {
      anker: path.join(root, 'zeta.md'),
      aktiv: { pfad: path.join(root, 'alpha.md'), text: 'ein Treffer nur' },
    });
    expect(res.gruppen.map((g) => g.gruppe)).toEqual(['zeta.md', 'alpha.md', 'unter/beta.md']);
    // Der Editor-Stand der aktiven Datei gilt trotzdem: ein Treffer statt zwei.
    expect(res.gruppen.find((g) => g.gruppe === 'alpha.md').anzahl).toBe(1);
  });

  it('bleibt ueber mehrere Laeufe bei derselben Reihenfolge', async () => {
    const root = fixture();
    const anker = path.join(root, 'unter/beta.md');
    const erste = await suche(root, { anker, aktiv: { pfad: anker, text: 'Treffer' } });
    // Zweiter Lauf, nachdem der Anwender in eine andere Datei gesprungen ist.
    const zweite = await suche(root, {
      anker,
      aktiv: { pfad: path.join(root, 'zeta.md'), text: 'Treffer' },
      generation: 2,
    });
    expect(zweite.gruppen.map((g) => g.gruppe)).toEqual(erste.gruppen.map((g) => g.gruppe));
    expect(zweite.gruppen[0].gruppe).toBe('unter/beta.md');
  });

  it('behandelt eine offene Datei ausserhalb des Bereichs als nicht zugehoerig', async () => {
    const root = fixture();
    const fremd = makeRoot();
    const res = await suche(root, {
      aktiv: { pfad: path.join(fremd, 'fremd.md'), text: 'Treffer Treffer' },
    });
    // Die fremde Datei erscheint nicht, der Bereich bleibt vollstaendig.
    expect(res.gruppen.map((g) => g.gruppe)).toEqual(['alpha.md', 'unter/beta.md', 'zeta.md']);
    expect(res.treffer).toHaveLength(4);
  });

  it('liefert ein leeres Ergebnis ohne Wurzel und ohne Muster', async () => {
    const root = fixture();
    expect((await sucheImBereich(null, { muster: 'Treffer' })).treffer).toHaveLength(0);
    expect((await sucheImBereich(root, { muster: '' })).treffer).toHaveLength(0);
  });

  it('faengt ein ungueltiges Regex-Muster ab, statt zu werfen', async () => {
    const root = fixture();
    const res = await sucheImBereich(root, { muster: '(', flags: 'gm', generation: 1 });
    expect(res.treffer).toHaveLength(0);
    expect(res.vorratModus).toBe('leer');
  });

  it('gibt die Generation des Aufrufs unveraendert zurueck', async () => {
    const root = fixture();
    const res = await suche(root, { generation: 42 });
    expect(res.generation).toBe(42);
  });

  it('verwirft einen ueberholten Aufbau, wenn eine juengere Generation laeuft', async () => {
    const root = fixture();
    const alt = sucheImBereich(root, { muster: 'Treffer', flags: 'gm', generation: 1 });
    const neu = sucheImBereich(root, { muster: 'Treffer', flags: 'gm', generation: 2 });
    const [altRes, neuRes] = await Promise.all([alt, neu]);
    // Der aeltere Lauf erkennt die juengere Generation und liefert nichts an.
    expect(altRes.vorratModus).toBe('ueberholt');
    expect(neuRes.treffer).toHaveLength(4);
  });

  // 4T-002331 (Epic 3E-000264): Ohne Tabellen bleibt die Antwort, wie sie war;
  // hinzu kommt allein der Umfang des Datensatz-Vorrats, hier null.
  it('liefert ohne Tabellen dieselbe Antwort wie bisher, erweitert um datensatzBytes 0', async () => {
    const root = fixture();
    const res = await suche(root);
    expect(Object.keys(res).sort()).toEqual(
      ['abgeschnitten', 'datensatzBytes', 'generation', 'gruppen', 'treffer', 'vorratModus'].sort(),
    );
    expect(res.datensatzBytes).toBe(0);
    expect(res.abgeschnitten).toBe(false);
    expect(res.vorratModus).toBe('vorrat');
    expect(res.treffer.every((t) => t.quelle === 'area')).toBe(true);
    expect(res.gruppen.map((g) => g.gruppe)).toEqual(['alpha.md', 'unter/beta.md', 'zeta.md']);
  });

  it('beachtet Gross- und Kleinschreibung ueber die uebergebenen Flags', async () => {
    const root = makeRoot();
    write(root, 'a.md', 'Treffer und treffer');
    expect((await suche(root, { flags: 'gm' })).treffer).toHaveLength(1);
    expect((await suche(root, { flags: 'gmi', generation: 2 })).treffer).toHaveLength(2);
  });
});

describe('Bereichs-Suchraum, Cache', () => {
  it('legt den Cache im konfigurierten Verzeichnis an und nutzt ihn beim zweiten Lauf', async () => {
    const root = fixture();
    const cacheDir = cacheDirFuer();
    konfiguriereBereichsSuche({ cacheVerzeichnis: cacheDir });

    await suche(root);
    const dateien = fs.readdirSync(cacheDir);
    expect(dateien).toHaveLength(1);
    const container = JSON.parse(fs.readFileSync(path.join(cacheDir, dateien[0]), 'utf8'));
    expect(container.v).toBe(CACHE_SCHEMA_VERSION);
    expect(container.dateien).toHaveLength(4);

    // Zweiter Lauf mit freigegebenem Vorrat: Die Texte kommen aus dem Cache,
    // das Ergebnis bleibt identisch.
    gibBereichsVorratFrei(root);
    const res = await suche(root, { generation: 2 });
    expect(res.treffer).toHaveLength(4);
  });

  it('liest eine geaenderte Datei neu und uebernimmt ihren neuen Stand', async () => {
    const root = fixture();
    konfiguriereBereichsSuche({ cacheVerzeichnis: cacheDirFuer() });
    await suche(root);

    gibBereichsVorratFrei(root);
    // Groesse aendert sich mit, damit der Abgleich unabhaengig von der
    // Zeitstempel-Aufloesung des Dateisystems greift.
    write(root, 'unter/gamma.md', 'jetzt mit Treffer und noch einem Treffer darin');
    const res = await suche(root, { generation: 2 });
    const gamma = res.gruppen.find((g) => g.gruppe === 'unter/gamma.md');
    expect(gamma).toBeTruthy();
    expect(gamma.anzahl).toBe(2);
  });

  it('nimmt eine geloeschte Datei aus dem Ergebnis', async () => {
    const root = fixture();
    konfiguriereBereichsSuche({ cacheVerzeichnis: cacheDirFuer() });
    await suche(root);

    gibBereichsVorratFrei(root);
    fs.rmSync(path.join(root, 'zeta.md'));
    const res = await suche(root, { generation: 2 });
    expect(res.gruppen.map((g) => g.gruppe)).toEqual(['alpha.md', 'unter/beta.md']);
  });

  it('baut bei defektem und bei versionsfremdem Cache still neu auf', async () => {
    const root = fixture();
    const cacheDir = cacheDirFuer();
    konfiguriereBereichsSuche({ cacheVerzeichnis: cacheDir });
    await suche(root);
    const datei = path.join(cacheDir, fs.readdirSync(cacheDir)[0]);

    fs.writeFileSync(datei, '{ kein gueltiges JSON', 'utf8');
    gibBereichsVorratFrei(root);
    expect((await suche(root, { generation: 2 })).treffer).toHaveLength(4);

    fs.writeFileSync(datei, JSON.stringify({ v: 999, dateien: [] }), 'utf8');
    gibBereichsVorratFrei(root);
    expect((await suche(root, { generation: 3 })).treffer).toHaveLength(4);
  });

  it('sucht ohne konfiguriertes Cache-Verzeichnis unveraendert weiter', async () => {
    const root = fixture();
    konfiguriereBereichsSuche({});
    const res = await suche(root);
    expect(res.treffer).toHaveLength(4);
    expect(res.vorratModus).toBe('vorrat');
  });
});

// 4T-000949 (Befund E-02, Story 4S-000787): Der geschriebene Stand eines offenen
// Dokuments, das nicht das aktive ist. Der Renderer schickt nur den Stand der
// aktiven Datei mit; jedes andere offene Dokument kam bis hierher von der
// Platte. Gemessen wird gegen die Puffer-Overlay-Schicht des Hauptprozesses.
describe('Bereichs-Suche: geschriebener Stand nicht-aktiver Dokumente', () => {
  it('findet Puffer-Text und findet Platten-Text derselben Datei nicht mehr', async () => {
    const root = makeRoot();
    write(root, 'start.md', 'Ohne Fundstelle');
    write(root, 'zweite.md', 'Hier steht Quittenbrot');

    // Anker: Der Platten-Stand ist auffindbar, solange kein Puffer vorliegt.
    const vorher = await sucheImBereich(root, {
      muster: 'Quittenbrot',
      flags: 'gm',
      generation: 1,
    });
    expect(vorher.gruppen.map((g) => g.gruppe)).toEqual(['zweite.md']);

    // Geschriebener, nicht gespeicherter Stand — ohne 'aktiv', denn genau das
    // ist der Fall: Die geaenderte Datei ist nicht die aktive.
    setBufferOverlay(path.join(root, 'zweite.md'), 'Jetzt steht hier Holunderblues');

    gibBereichsVorratFrei(root);
    const neu = await sucheImBereich(root, {
      muster: 'Holunderblues',
      flags: 'gm',
      generation: 2,
    });
    expect(neu.gruppen.map((g) => g.gruppe)).toEqual(['zweite.md']);

    gibBereichsVorratFrei(root);
    const alt = await sucheImBereich(root, { muster: 'Quittenbrot', flags: 'gm', generation: 3 });
    expect(alt.gruppen).toEqual([]);
    // Die Platte ist unberuehrt geblieben.
    expect(fs.readFileSync(path.join(root, 'zweite.md'), 'utf8')).toContain('Quittenbrot');
  });
});

// 4T-001260 (Epic 3E-000272): Die Obergrenze je einzelner Datei.
//
// Der Mangel: Der 50-MB-Deckel galt fuer den ganzen Bereich, also traf eine
// einzige sehr grosse Datei jedes andere Dokument mit. Gemessen am 2026-09-05:
// 200 Prosa-Dokumente (7,8 MB) brauchten allein 33 ms je Suchlauf, neben einer
// 53-MB-Datei 192 ms, weil der ganze Bereich in den Direkt-Modus fiel. Nach der
// Behebung bleibt derselbe Bestand im Vorrats-Modus und braucht 112 ms.
//
// Ein Test mit echten 10 MB waere teuer und langsam; geprueft wird deshalb die
// Mechanik an der Grenze selbst, mit einer Datei knapp darueber. Die Groesse
// entsteht aus Fuelltext, nicht aus einer Fixture-Datei.
describe('Bereichs-Suchraum: Obergrenze je Datei (4T-001260)', () => {
  // Knapp ueber MAX_DATEI_BYTES (10 MB). Der Fuelltext traegt den Suchbegriff
  // genau einmal, damit die Trefferzahl eindeutig bleibt.
  function schreibeRiesen(root, rel) {
    const block = 'Fuellmaterial ohne Fundstelle. '.repeat(1000);
    const teile = [];
    for (let i = 0; i < 340; i++) teile.push(block);
    teile.push('Hier steht ein Treffer im Riesen.');
    write(root, rel, teile.join('\n\n'));
  }

  it('haelt den Bereich im Vorrats-Modus, obwohl eine Datei den Deckel spraenge', async () => {
    const root = fixture();
    schreibeRiesen(root, 'riese.md');
    const res = await suche(root);
    // Der Kern der Behebung: Vor ihr fiel der ganze Bereich auf 'direkt',
    // sobald eine einzelne Datei den gemeinsamen Deckel aufbrauchte.
    expect(res.vorratModus).toBe('vorrat');
  });

  it('findet trotzdem in der grossen Datei', async () => {
    const root = fixture();
    schreibeRiesen(root, 'riese.md');
    const res = await suche(root);
    // Die Datei ist nicht im Vorrat, wird aber je Lauf gelesen — sie faellt aus
    // dem Speicher, nicht aus dem Trefferraum.
    expect(res.gruppen.map((g) => g.gruppe)).toContain('riese.md');
  });

  it('laesst die uebrigen Dateien unberuehrt', async () => {
    const root = fixture();
    schreibeRiesen(root, 'riese.md');
    const res = await suche(root);
    const gruppen = res.gruppen.map((g) => g.gruppe);
    for (const erwartet of ['alpha.md', 'unter/beta.md', 'zeta.md']) {
      expect(gruppen).toContain(erwartet);
    }
  });

  it('nimmt den Puffer-Stand der grossen Datei vor dem Platten-Stand', async () => {
    // Die Zusage «gefunden wird auch Ungespeichertes» darf nicht an der
    // Dateigroesse haengen: Auch die nachgelesene Riesen-Datei kommt aus dem
    // Puffer, wenn einer vorliegt.
    const root = fixture();
    schreibeRiesen(root, 'riese.md');
    setBufferOverlay(path.join(root, 'riese.md'), 'Nur ein Treffer aus dem Puffer.');
    const res = await suche(root);
    const gruppe = res.gruppen.find((g) => g.gruppe === 'riese.md');
    expect(gruppe).toBeTruthy();
    expect(gruppe.anzahl).toBe(1);
  });
});

// 4T-003276: Zwei Fenster im selben Bereich. Jedes Fenster zählt seine Läufe
// selbst; eine Lauf-Nummer sagt deshalb nur etwas über Läufe desselben Fensters.
// Bis dahin galt der Lauf des einen Fensters als überholt, sobald das andere
// suchte, und seine Trefferliste zeigte null Treffer.
describe('Bereichs-Suche aus zwei Fenstern (4T-003276)', () => {
  // Zählt die Aufbauten am Scan: Jeder Aufbau liest die Wurzel genau einmal.
  function zaehleAufbauten(root) {
    const spion = vi.spyOn(fs.promises, 'readdir');
    return () => spion.mock.calls.filter(([dir]) => dir === root).length;
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('liefert beiden Fenstern alle Treffer, auch wenn das zweite die kleinere Nummer hat', async () => {
    const root = fixture();
    const [a, b] = await Promise.all([
      suche(root, { absender: 1, generation: 5 }),
      suche(root, { absender: 2, generation: 2 }),
    ]);
    expect([a.treffer.length, b.treffer.length]).toEqual([4, 4]);
    expect([a.generation, b.generation]).toEqual([5, 2]);
    // Der zweite Durchgang trifft auf den fertigen Vorrat, der erste baute ihn.
    const [c, d] = await Promise.all([
      suche(root, { absender: 1, generation: 6 }),
      suche(root, { absender: 2, generation: 3 }),
    ]);
    expect([c.treffer.length, d.treffer.length]).toEqual([4, 4]);
  });

  it('liefert beiden Fenstern alle Treffer auch oberhalb des Speicher-Deckels', async () => {
    const root = fixture();
    konfiguriereBereichsSuche({ maxVorratBytes: 1 });
    const [a, b] = await Promise.all([
      suche(root, { absender: 1, generation: 5 }),
      suche(root, { absender: 2, generation: 2 }),
    ]);
    expect([a.vorratModus, b.vorratModus]).toEqual(['direkt', 'direkt']);
    expect([a.treffer.length, b.treffer.length]).toEqual([4, 4]);
  });

  it('überholt weiterhin den älteren Lauf desselben Fensters, nicht den des anderen', async () => {
    const root = fixture();
    const [alt, fremd, neu] = await Promise.all([
      suche(root, { absender: 1, generation: 1 }),
      suche(root, { absender: 2, generation: 9 }),
      suche(root, { absender: 1, generation: 2 }),
    ]);
    expect(alt.vorratModus).toBe('ueberholt');
    expect(alt.treffer).toEqual([]);
    expect([fremd.treffer.length, neu.treffer.length]).toEqual([4, 4]);
  });

  it('baut den Vorrat für beide Fenster nur einmal, auch wenn eines seinen Lauf überholt', async () => {
    const root = fixture();
    const aufbauten = zaehleAufbauten(root);
    const ergebnisse = await Promise.all([
      suche(root, { absender: 1, generation: 1 }),
      suche(root, { absender: 2, generation: 1 }),
      suche(root, { absender: 1, generation: 2 }),
    ]);
    expect(ergebnisse.map((r) => r.treffer.length)).toEqual([0, 4, 4]);
    expect(aufbauten()).toBe(1);
  });

  it('lässt den Lauf eines Fensters zu Ende gehen, wenn das andere die Suche schließt', async () => {
    const root = fixture();
    const a = suche(root, { absender: 1, generation: 3 });
    const b = suche(root, { absender: 2, generation: 1 });
    gibBereichsVorratFrei(root, 1);
    expect((await a).vorratModus).toBe('ueberholt');
    expect((await b).treffer).toHaveLength(4);
    // Auch am fertigen Vorrat: Fenster 2 sucht noch, der Vorrat bleibt ihm.
    gibBereichsVorratFrei(root, 1);
    expect(suchStandFuer(root, 'alpha.md')).not.toBeNull();
  });

  it('bricht den Aufbau ab und behält nichts, wenn niemand mehr wartet', async () => {
    const root = fixture();
    const cacheDir = cacheDirFuer();
    konfiguriereBereichsSuche({ cacheVerzeichnis: cacheDir });
    const a = suche(root, { absender: 1, generation: 1 });
    gibBereichsVorratFrei(root, 1);
    expect((await a).vorratModus).toBe('ueberholt');
    expect(suchStandFuer(root, 'alpha.md')).toBeNull();
    // Abgebrochen und nicht nur verworfen: Der Cache entsteht am Ende des Aufbaus.
    expect(fs.readdirSync(cacheDir)).toEqual([]);
  });

  it('gibt den Vorrat frei, sobald das letzte suchende Fenster schließt', async () => {
    const root = fixture();
    await suche(root, { absender: 1 });
    await suche(root, { absender: 2 });
    gibBereichsVorratFrei(root, 2);
    expect(suchStandFuer(root, 'alpha.md')).not.toBeNull();
    // Ohne Wurzel: Das Fenster hat seinen Bereich bereits verlassen.
    gibBereichsVorratFrei(null, 1);
    expect(suchStandFuer(root, 'alpha.md')).toBeNull();
  });

  it('gibt den Vorrat des alten Bereichs frei, wenn das Fenster in einem anderen sucht', async () => {
    const alt = fixture();
    const neu = fixture();
    await suche(alt, { absender: 1 });
    await suche(neu, { absender: 1, generation: 2 });
    expect(suchStandFuer(alt, 'alpha.md')).toBeNull();
    expect(suchStandFuer(neu, 'alpha.md')).not.toBeNull();
  });

  // «Ersetzen im Bereich» gibt ohne Absender frei, weil sich die Dateien geändert
  // haben: Die Texte sind hinfällig, die Suche des anderen Fensters nicht.
  describe('Freigabe ohne Absender während eines Laufs', () => {
    // Danach hat der Bereich 6 statt 4 Treffer: alpha 2, beta 1, zeta 3.
    function ersetzeUndGibFrei(root) {
      write(root, 'zeta.md', 'Treffer, Treffer und Treffer');
      gibBereichsVorratFrei(root);
    }

    it('setzt einen Lauf im Aufbau auf dem neuen Stand neu auf', async () => {
      const root = fixture();
      const b = suche(root, { absender: 2 });
      ersetzeUndGibFrei(root);
      const res = await b;
      expect(res.treffer).toHaveLength(6);
      expect([res.vorratModus, res.generation]).toEqual(['vorrat', 1]);
    });

    it('setzt einen Lauf auf dem fertigen Vorrat auf dem neuen Stand neu auf', async () => {
      const root = fixture();
      await suche(root, { absender: 2 });
      const b = suche(root, { absender: 2, generation: 2 });
      ersetzeUndGibFrei(root);
      expect((await b).treffer).toHaveLength(6);
    });

    it('setzt einen Lauf oberhalb des Speicher-Deckels mitten im Lesen neu auf', async () => {
      const root = fixture();
      konfiguriereBereichsSuche({ maxVorratBytes: 1 });
      await suche(root, { absender: 2 });
      const lies = fs.promises.readFile;
      let offen = true;
      vi.spyOn(fs.promises, 'readFile').mockImplementation(async (...args) => {
        const text = await lies(...args);
        if (offen) {
          offen = false;
          ersetzeUndGibFrei(root);
        }
        return text;
      });
      const res = await suche(root, { absender: 2, generation: 2 });
      expect(offen).toBe(false);
      expect(res.vorratModus).toBe('direkt');
      expect(res.treffer).toHaveLength(6);
    });

    it('lässt überholte Läufe überholt und bereichsTexte ohne Text enden', async () => {
      const root = fixture();
      const alt = suche(root, { absender: 1 });
      const texte = bereichsTexte(root);
      ersetzeUndGibFrei(root);
      const neu = await suche(root, { absender: 1, generation: 2 });
      expect(neu.treffer).toHaveLength(6);
      expect((await alt).vorratModus).toBe('ueberholt');
      expect(await texte).toEqual({ modus: 'ueberholt', eintraege: [] });
    });

    it('behält nichts, wenn danach das letzte Fenster schließt', async () => {
      const root = fixture();
      const b = suche(root, { absender: 2 });
      ersetzeUndGibFrei(root);
      await b;
      expect(suchStandFuer(root, 'alpha.md')).not.toBeNull();
      gibBereichsVorratFrei(root, 2);
      expect(suchStandFuer(root, 'alpha.md')).toBeNull();
      // Auch wenn das Fenster schließt, bevor der neu aufgesetzte Lauf fertig ist.
      const c = suche(root, { absender: 2, generation: 2 });
      ersetzeUndGibFrei(root);
      gibBereichsVorratFrei(root, 2);
      expect((await c).vorratModus).toBe('ueberholt');
      expect(suchStandFuer(root, 'alpha.md')).toBeNull();
    });

    it('läuft nicht endlos, wenn jeder Anlauf wieder verworfen wird', async () => {
      const root = fixture();
      const lies = fs.promises.readdir;
      let anlaeufe = 0;
      vi.spyOn(fs.promises, 'readdir').mockImplementation((dir, opt) => {
        if (dir === root) {
          anlaeufe += 1;
          queueMicrotask(() => gibBereichsVorratFrei(root));
        }
        return lies(dir, opt);
      });
      expect((await suche(root, { absender: 2 })).vorratModus).toBe('ueberholt');
      expect(anlaeufe).toBe(5);
    });
  });

  it('entwertet mit bereichsTexte keinen Lauf und teilt dessen Aufbau', async () => {
    const root = fixture();
    const aufbauten = zaehleAufbauten(root);
    const [texte, a] = await Promise.all([
      bereichsTexte(root),
      suche(root, { absender: 1, generation: 7 }),
    ]);
    expect(texte.modus).toBe('vorrat');
    expect(texte.eintraege).toHaveLength(4);
    expect(a.treffer).toHaveLength(4);
    expect(aufbauten()).toBe(1);
  });

  // Der Absender entsteht im Haupt-Prozess: aus dem sendenden Fenster und nie
  // aus den Angaben des Renderers.
  describe('Kanäle areaSearch:run und areaSearch:release', () => {
    function kanaele(wurzelVon) {
      const handlers = new Map();
      registerIndexViewsIpc((name, fn) => handlers.set(name, fn), {
        areaRootForEvent: (event) => wurzelVon.get(event.sender.id) || null,
        getStore: () => null,
        backlinks: {},
        sucheImBereich,
        gibBereichsVorratFrei,
      });
      return handlers;
    }
    function fenster(id) {
      return { sender: Object.assign(new EventEmitter(), { id }) };
    }
    const auftrag = (generation) => ({ muster: 'Treffer', flags: 'gm', generation, absender: 9 });

    it('trennt die Läufe nach dem sendenden Fenster', async () => {
      const root = fixture();
      const handlers = kanaele(
        new Map([
          [1, root],
          [2, root],
        ]),
      );
      const run = handlers.get('areaSearch:run');
      const [a, b] = await Promise.all([run(fenster(1), auftrag(5)), run(fenster(2), auftrag(2))]);
      expect([a.treffer.length, b.treffer.length]).toEqual([4, 4]);
    });

    it('lässt ein Fenster ohne Bereich den Lauf eines anderen nicht beenden', async () => {
      const root = fixture();
      const handlers = kanaele(new Map([[2, root]]));
      const b = handlers.get('areaSearch:run')(fenster(2), auftrag(1));
      expect(handlers.get('areaSearch:release')(fenster(1))).toBe(true);
      expect((await b).treffer).toHaveLength(4);
    });

    it('gibt den Vorrat eines geschlossenen Fensters frei und hängt sich nur einmal ein', async () => {
      const root = fixture();
      const handlers = kanaele(new Map([[1, root]]));
      const f = fenster(1);
      await handlers.get('areaSearch:run')(f, auftrag(1));
      await handlers.get('areaSearch:run')(f, auftrag(2));
      expect(f.sender.listenerCount('destroyed')).toBe(1);
      expect(suchStandFuer(root, 'alpha.md')).not.toBeNull();
      f.sender.emit('destroyed');
      expect(suchStandFuer(root, 'alpha.md')).toBeNull();
    });
  });
});
