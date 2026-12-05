// 4T-002869 (Epic 3E-000451, Story 4S-001262): Verlust-Fall V3, das Abhaken
// einer Aufgabe und das Ereignis aus der Aufgaben-Abfrage. Beide Kanäle aus
// src/main/ipc/index-views.js schreiben in eine Datei, die in keinem Fenster
// geöffnet ist: `task:applyLineEdit` (Weg W5) ersetzt eine Aufgaben-Zeile,
// `events:applyFrontmatterEdit` (Weg W6) setzt Felder im Frontmatter. Geprüft
// wird jeweils beim Lesen (`computeLineReplacement` bzw. `istFeldKonflikt`);
// danach folgen asynchrone Schritte bis zum Schreiben. Was in diesem Fenster in
// die Datei geschrieben wird, überschreibt der Kanal still (Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 4, Wege W5 und W6).
//
// **Bis 4T-002877 stand die Aussage über den Verlust unter `it.fails`**, weil
// der Verlust eintrat. Seit beide Kanäle im Platz der Datei vor dem Schreiben
// vergleichen und es am frischen Stand erneut versuchen, besteht sie, und
// `.fails` ist entfernt (4T-002877, Lösung).
//
// **Auflage der Steuerung:** Je Kanal hält ein gewöhnlicher Fall die
// Vorbereitung fest: Die Datei steht, Kanal und Einschub laufen ohne Fehler
// durch, und der Einschub hat zwischen Lesen und Schreiben stattgefunden.
//
// **Einschub.** Die Naht ist `deps.resolveHistoryFor`, die beide Kanäle nach
// dem Lesen und vor dem Schreiben rufen. Beim ersten Durchlauf schreibt sie die
// fremde Änderung unmittelbar auf die Platte, denn ein erneuter Versuch
// durchläuft die Naht noch einmal. Das stellt einen fremden Schreiber nach, den
// allein der Vergleich vor dem Schreiben bemerkt; er wartet nie in einer Reihe.
//
// **Aussage.** Die fremde Änderung steht danach in der Datei. Meldet der Kanal
// stattdessen einen Konflikt, schreibt er nicht, und die fremde Änderung steht
// ebenso in der Datei; die eine Aussage deckt damit beide zulässigen Ausgänge.
// Stillschweigend verloren ist sie nie.
//
// Angemeldet werden die Kanäle über die Handler-Tabelle mit dem echten
// Bereichs-Index (Vorbild test/unit/index-rundruf.test.js); alles über
// `require`, damit dieselben Modul-Instanzen gelten.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const backlinks = require('../../src/main/backlinks.js');
const { registerIndexViewsIpc } = require('../../src/main/ipc/index-views.js');

const tmpDirs = [];
afterEach(() => {
  backlinks.clearAllBufferOverlays();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');

const FREMD = 'Fremder Absatz, geschrieben zwischen Lesen und Schreiben.';

function ordner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-v3-abfrage-'));
  tmpDirs.push(dir);
  return dir;
}

// Die Kanäle mit der Naht `resolveHistoryFor`. Beim ersten Durchlauf für
// `zielPfad` hängt sie die fremde Änderung an die Datei an.
function kanaele(zielPfad) {
  const handlers = new Map();
  const spur = { nahtAufrufe: 0, eingeschoben: false, standNachEinschub: null };
  registerIndexViewsIpc((name, fn) => handlers.set(name, fn), {
    senderWindow: () => null,
    areaOfWindow: () => null,
    areaRootForEvent: () => null,
    getStore: () => null,
    backlinks,
    collectAreaStats: () => null,
    sucheImBereich: () => null,
    gibBereichsVorratFrei: () => {},
    readAreaProfilesConfig: () => null,
    resolveAreaStartPage: () => null,
    resolveHistoryFor: async (_owner, pfad) => {
      spur.nahtAufrufe += 1;
      if (!spur.eingeschoben && path.resolve(pfad) === path.resolve(zielPfad)) {
        spur.eingeschoben = true;
        fs.appendFileSync(zielPfad, `\n${FREMD}\n`, 'utf8');
        spur.standNachEinschub = lies(zielPfad);
      }
      return { effective: false };
    },
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => ({ ok: true }),
  });
  const ev = { sender: { id: 1 } };
  return {
    spur,
    hake: (params) => handlers.get('task:applyLineEdit')(ev, params),
    ereignis: (params) => handlers.get('events:applyFrontmatterEdit')(ev, params),
  };
}

// W5: Abhaken einer Aufgabe in einer nicht geöffneten Datei.
async function fuehreAbhakenVor() {
  const dir = ordner();
  const datei = path.join(dir, 'Aufgaben.md');
  fs.writeFileSync(datei, '# Aufgaben\n\n- [ ] Erste Aufgabe\n- [ ] Zweite Aufgabe\n', 'utf8');
  const stehtVorher = fs.existsSync(datei);
  const k = kanaele(datei);
  const ergebnis = await k.hake({
    filePath: datei,
    line: 3,
    expectedText: '- [ ] Erste Aufgabe',
    newText: '- [x] Erste Aufgabe',
  });
  return { datei, stehtVorher, spur: k.spur, ergebnis, inhalt: lies(datei) };
}

// W6: Angaben eines Ereignisses aus der Aufgaben-Abfrage.
async function fuehreEreignisVor() {
  const dir = ordner();
  const datei = path.join(dir, 'Termin.md');
  fs.writeFileSync(
    datei,
    '---\ntitel: Abstimmung\nevent-start: 2026-11-26\n---\n\nNotizen zum Termin.\n',
    'utf8',
  );
  const stehtVorher = fs.existsSync(datei);
  const k = kanaele(datei);
  const ergebnis = await k.ereignis({
    filePath: datei,
    updates: { 'event-start': '2026-11-27' },
    expectedFields: { titel: 'Abstimmung' },
  });
  return { datei, stehtVorher, spur: k.spur, ergebnis, inhalt: lies(datei) };
}

// Gemeinsame Vorbereitungs-Aussage beider Kanäle.
function pruefeVorbereitung(v) {
  expect(v.stehtVorher).toBe(true);
  // Der Kanal läuft ohne Fehler durch: heute geschrieben, nach dem Schließen
  // geschrieben nach erneutem Versuch oder als Konflikt gemeldet.
  expect(v.ergebnis.error).toBeUndefined();
  expect(v.ergebnis.ok === true || v.ergebnis.reason === 'conflict').toBe(true);
  // Der Einschub lag zwischen Lesen und Schreiben und ist auf der Platte
  // angekommen.
  expect(v.spur.nahtAufrufe).toBeGreaterThanOrEqual(1);
  expect(v.spur.eingeschoben).toBe(true);
  expect(v.spur.standNachEinschub).toContain(FREMD);
}

describe('Verlust-Fall V3: Abhaken aus der Aufgaben-Abfrage (4T-002869, AK2, Weg W5)', () => {
  it('Vorbereitung: Datei steht, Abhaken und Einschub laufen ohne Fehler', async () => {
    const v = await fuehreAbhakenVor();
    pruefeVorbereitung(v);
    // Die eigene Änderung des Kanals ist in jedem Fall in der Datei.
    expect(v.inhalt).toContain('- [x] Erste Aufgabe');
  });

  it('die zwischen Lesen und Schreiben geschriebene Änderung ist danach noch in der Datei', async () => {
    const v = await fuehreAbhakenVor();
    expect(v.inhalt).toContain(FREMD);
  });
});

describe('Verlust-Fall V3: Ereignis aus der Aufgaben-Abfrage (4T-002869, AK2, Weg W6)', () => {
  it('Vorbereitung: Datei steht, Ereignis-Änderung und Einschub laufen ohne Fehler', async () => {
    const v = await fuehreEreignisVor();
    pruefeVorbereitung(v);
    expect(v.inhalt).toContain('2026-11-27');
  });

  it('die zwischen Lesen und Schreiben geschriebene Änderung ist danach noch in der Datei', async () => {
    const v = await fuehreEreignisVor();
    expect(v.inhalt).toContain(FREMD);
  });
});
