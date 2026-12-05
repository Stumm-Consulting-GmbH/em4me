// 4T-002869 (Epic 3E-000451, Story 4S-001262): Verlust-Fall V4, das Ersetzen
// über viele Dateien und das Umbenennen eines Tags. Beide laufen über die
// Ersetzen-Strecke in src/main/area/area-replace.js (Weg W7). Sie vergleicht
// beim Lesen gegen den Stand der Suche (`istDerselbeStand`); danach folgen die
// Zwangs-Sicherung und die Historien-Schaltung, erst dann wird geschrieben. Was
// in diesem Fenster in die Datei geschrieben wurde, überschrieb die Strecke bis
// 4T-002878 still (Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 4, Weg W7).
//
// **Seit 4T-002878 ohne `it.fails`.** Die Aussage über den Verlust stand unter
// `it.fails`, solange der Verlust eintrat. Seit die Strecke über den Baustein
// schreibt, vergleicht sie unmittelbar vor dem Schreiben: Der Einschub in der
// Zwangs-Sicherung führt zum Zusammenstoß, der erneute Versuch liest die
// fremde Änderung, findet den Stand der Suche nicht mehr und meldet die Datei
// als verändert, ohne zu schreiben.
//
// **Auflage der Steuerung:** Eine Prüfung unter `.fails` ist auch grün, wenn sie
// aus einem fremden Grund scheitert. Deshalb hält je Fall ein gewöhnlicher,
// grüner Fall die Vorbereitung fest: Die Dateien stehen, die Suche hat die
// Fundstellen geliefert, Strecke und Einschub laufen ohne Fehler durch, und
// der Einschub hat zwischen Lesen und Schreiben stattgefunden.
//
// **Einschub.** Die Naht ist `recordMddOnSave`, die die Strecke nach dem Lesen
// und vor dem Schreiben für die Zwangs-Sicherung ruft; sie liefert `{ ok: true }`.
// Beim ersten Durchlauf für die Ziel-Datei schreibt sie die fremde Änderung
// unmittelbar auf die Platte, denn ein erneuter Versuch durchläuft die Naht
// noch einmal. Das stellt einen fremden Schreiber nach, den allein der
// Vergleich vor dem Schreiben bemerkt; er wartet nie in einer Reihe.
//
// **Aussage.** Die fremde Änderung steht danach in der Datei. Meldet die
// Strecke stattdessen einen Konflikt, schreibt sie nicht, und die fremde
// Änderung steht ebenso in der Datei; die eine Aussage deckt damit beide
// zulässigen Ausgänge. Stillschweigend verloren ist sie nie.
//
// Aufbau nach test/unit/area-replace.test.js (`streckeFuer`, `auswahl`) und
// test/unit/tag-umbenennung.test.js (`laufOptionen`, `alleFundstellen`). Alle
// Module über createRequire aus EINEM Modul-Graphen: Der Vorrat der Suche ist
// Modul-Zustand, und über zwei Instanzen fände die Strecke ihren Bezugs-Stand
// nie.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { sucheImBereich, gibBereichsVorratFrei } = require('../../src/main/area/area-search.js');
const { ermittleUmbenennung } = require('../../src/main/area/tag-rename.js');
const { createAreaReplace } = require('../../src/main/area/area-replace.js');
const { createMddHistory } = require('../../src/main/documents/mdd-history.js');
const { clearAllBufferOverlays } = require('../../src/main/backlinks.js');

const tmpDirs = [];
afterEach(() => {
  clearAllBufferOverlays();
  gibBereichsVorratFrei();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');

const FREMD = 'Fremder Absatz, geschrieben zwischen Lesen und Schreiben.';

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-v4-ersetzen-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, inhalt) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt, 'utf8');
  return p;
}

// Die Strecke mit der echten Historien-Schaltung (ab Werk aus) und der Naht
// `recordMddOnSave`. Beim ersten Durchlauf für `zielPfad` hängt die Naht die
// fremde Änderung an die Datei an.
function streckeFuer(root, zielPfad) {
  const store = { get: (_schluessel, vorgabe) => vorgabe };
  const historie = createMddHistory({
    getStore: () => store,
    areaOfWindow: () => ({ rootPath: root }),
    readAreaHistoryDefault: async () => undefined,
  });
  const spur = { nahtAufrufe: 0, eingeschoben: false, standNachEinschub: null };
  const { ersetzeImBereich } = createAreaReplace({
    resolveHistoryFor: historie.resolveHistoryFor,
    recordMddOnSave: async (_owner, pfad) => {
      spur.nahtAufrufe += 1;
      if (!spur.eingeschoben && path.resolve(pfad) === path.resolve(zielPfad)) {
        spur.eingeschoben = true;
        fs.appendFileSync(zielPfad, `\n${FREMD}\n`, 'utf8');
        spur.standNachEinschub = lies(zielPfad);
      }
      return { ok: true };
    },
  });
  return { ersetzeImBereich, spur };
}

// Ein echter Suchlauf, dessen Treffer nach Datei gebündelt werden, wie sie der
// Anzeige-Prozess schickt.
async function auswahl(root, muster, flags = 'gm') {
  const ergebnis = await sucheImBereich(root, { muster, flags, generation: 1 });
  const nachPfad = new Map();
  for (const treffer of ergebnis.treffer) {
    const pfad = treffer.sprung.kennung;
    if (!nachPfad.has(pfad)) nachPfad.set(pfad, { pfad, offsets: [] });
    nachPfad.get(pfad).offsets.push(treffer.sprung.offset);
  }
  return nachPfad;
}

// Muster und Ersetzung der Bedienung für die Tag-Umbenennung (Fassung aus
// test/unit/tag-umbenennung.test.js).
function laufOptionen(alt, neu) {
  const geschuetzt = alt.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
  return {
    muster: `${geschuetzt}((?:/[\\p{L}\\p{N}_-][\\p{L}\\p{N}_/-]*)?)`,
    flags: 'gui',
    ersetzung: `${neu}$1`,
    regexModus: true,
    tag: { alt, neu },
  };
}

function alleFundstellen(ergebnis) {
  const nachPfad = new Map();
  for (const treffer of ergebnis.treffer) {
    const pfad = treffer.sprung.kennung;
    if (!nachPfad.has(pfad)) nachPfad.set(pfad, { pfad, offsets: [], frontmatter: [] });
    const zusatz = treffer.zusatz || {};
    if (zusatz.art === 'frontmatter') nachPfad.get(pfad).frontmatter.push(zusatz.index);
    else nachPfad.get(pfad).offsets.push(treffer.sprung.offset);
  }
  return [...nachPfad.values()];
}

// Ersetzen über zwei Dateien; der Einschub trifft die erste.
async function fuehreErsetzenVor() {
  const root = makeRoot();
  const alpha = write(root, 'alpha.md', 'Notiz eins\nzweite Notiz\n');
  const beta = write(root, 'unter/beta.md', 'dritte Notiz\n');
  const stehtVorher = fs.existsSync(alpha) && fs.existsSync(beta);
  const gefunden = await auswahl(root, 'Notiz');
  const dateien = [gefunden.get(alpha), gefunden.get(beta)].filter(Boolean);
  const { ersetzeImBereich, spur } = streckeFuer(root, alpha);
  const ergebnis = await ersetzeImBereich(root, {
    muster: 'Notiz',
    flags: 'gm',
    ersetzung: 'Merk',
    dateien,
  });
  return {
    ziel: alpha,
    stehtVorher,
    dateien,
    spur,
    ergebnis,
    inhalt: lies(alpha),
    inhaltBeta: lies(beta),
  };
}

// Tag umbenennen in Fließtext und Frontmatter einer Datei.
async function fuehreTagVor() {
  const root = makeRoot();
  const ziel = write(
    root,
    'notiz.md',
    '---\ntitel: Probe\ntags:\n  - projekt\n---\n\nText mit #projekt im Fließtext.\n',
  );
  const stehtVorher = fs.existsSync(ziel);
  const gefunden = await ermittleUmbenennung(root, { alt: 'projekt', neu: 'arbeit', aktiv: null });
  const dateien = alleFundstellen(gefunden);
  const { ersetzeImBereich, spur } = streckeFuer(root, ziel);
  const ergebnis = await ersetzeImBereich(root, { ...laufOptionen('projekt', 'arbeit'), dateien });
  return { ziel, stehtVorher, dateien, spur, ergebnis, inhalt: lies(ziel) };
}

// Gemeinsame Vorbereitungs-Aussage beider Fälle.
function pruefeVorbereitung(v) {
  expect(v.stehtVorher).toBe(true);
  expect(v.dateien.length).toBeGreaterThanOrEqual(1);
  // Die Strecke läuft ohne Fehler durch: heute geschrieben, nach dem Schließen
  // geschrieben nach erneutem Versuch oder als verändert gemeldet.
  expect(v.ergebnis.fehlgeschlagen).toEqual([]);
  const ausgaenge = [...v.ergebnis.geaendert.map((g) => g.pfad), ...v.ergebnis.veraendert].map(
    (p) => path.resolve(p),
  );
  expect(ausgaenge).toContain(path.resolve(v.ziel));
  // Der Einschub lag zwischen Lesen und Schreiben und ist auf der Platte
  // angekommen.
  expect(v.spur.nahtAufrufe).toBeGreaterThanOrEqual(1);
  expect(v.spur.eingeschoben).toBe(true);
  expect(v.spur.standNachEinschub).toContain(FREMD);
}

describe('Verlust-Fall V4: Ersetzen über viele Dateien (4T-002869, AK3, Weg W7)', () => {
  it('Vorbereitung: Dateien stehen, Suche, Ersetzen und Einschub laufen ohne Fehler', async () => {
    const v = await fuehreErsetzenVor();
    pruefeVorbereitung(v);
    expect(v.dateien).toHaveLength(2);
    // Die zweite Datei ist vom Einschub unberührt und in jedem Fall ersetzt.
    expect(v.inhaltBeta).toBe('dritte Merk\n');
  });

  it('die zwischen Lesen und Schreiben geschriebene Änderung ist danach noch in der Datei', async () => {
    const v = await fuehreErsetzenVor();
    expect(v.inhalt).toContain(FREMD);
    // 4T-002878: gemeldet statt geschrieben, die zweite Datei geschrieben.
    expect(v.ergebnis.veraendert.map((p) => path.resolve(p))).toEqual([path.resolve(v.ziel)]);
    expect(v.ergebnis.geaendert).toHaveLength(1);
  });
});

describe('Verlust-Fall V4: Tag umbenennen (4T-002869, AK3, Weg W7)', () => {
  it('Vorbereitung: Datei steht, Ermittlung, Umbenennung und Einschub laufen ohne Fehler', async () => {
    const v = await fuehreTagVor();
    pruefeVorbereitung(v);
    // Beide Notationen wurden gefunden: Fließtext und Frontmatter.
    expect(v.dateien[0].offsets.length).toBeGreaterThanOrEqual(1);
    expect(v.dateien[0].frontmatter.length).toBeGreaterThanOrEqual(1);
  });

  it('die zwischen Lesen und Schreiben geschriebene Änderung ist danach noch in der Datei', async () => {
    const v = await fuehreTagVor();
    expect(v.inhalt).toContain(FREMD);
    // 4T-002878: gemeldet statt geschrieben.
    expect(v.ergebnis.veraendert.map((p) => path.resolve(p))).toEqual([path.resolve(v.ziel)]);
    expect(v.ergebnis.geaendert).toEqual([]);
  });
});
