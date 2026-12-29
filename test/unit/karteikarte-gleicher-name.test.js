// 4T-002529 (Zusatz-Messung): Was geschieht, wenn «Neue Karteikarte» ein zweites
// Mal mit demselben Namen gewählt wird, und wann der Index die neue Karteikarte
// zählt.
//
// Der Anlass: Nach dem Anlegen steht in der Übersicht die alte Zahl, und der
// Anwender versucht es noch einmal. Gemessen wird an der echten Schreib-
// Schnittstelle mit echter Schlüssel-Regel und am echten Bereichs-Index samt
// Datei-Beobachter, mit genau der Anweisung, die «Neue Karteikarte» sendet.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';

const require = createRequire(import.meta.url);
const backlinks = require('../../src/main/backlinks.js');
const store = require('../../src/main/index/store.js');
const { vergissAlleDefinitionen } = require('../../src/main/index/datensatz-erfassung.js');
const { zwischenspeicherLeeren } = require('../../src/main/index/datensatz-zugriff.js');
const { zahlDerKarteikarten } = require('../../src/main/index/karteikarten-erfassung.js');
const { erzeugeSchreibSchnittstelle } = require('../../src/main/database/record-auftrag.js');
const { erzeugePruefNaht } = require('../../src/main/database/record-regeln.js');
const { schluesselRegel } = require('../../src/main/database/record-regel-schluessel.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = require('../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require('../../src/main/database/intent-recovery.js');
const { pathCompareKey } = require('../../src/shared/platform.js');
const { registerDatabaseIpc } = require('../../src/main/ipc/database.js');

const BESITZER = 'karteikarte-gleicher-name';
const KANAL_BESITZER = '7:database';
let wurzeln = [];
let verwaltungen = [];

afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  vergissAlleDefinitionen();
  zwischenspeicherLeeren();
  const gemerkt = merkeZwischenspeicher(wurzeln);
  vi.useFakeTimers();
  for (const w of wurzeln) {
    backlinks.releaseRoot(w, BESITZER);
    backlinks.releaseRoot(w, KANAL_BESITZER);
  }
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  await warteAufZwischenspeicher(gemerkt);
  for (const w of wurzeln) {
    try {
      fs.rmSync(w, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  wurzeln = [];
});

const AUTOREN = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: name',
  '    - name: ort',
  '  key: name',
  '  lastId: 1',
  '---',
  '',
].join('\n');
const ADA = [
  '---',
  'db-record: r-00001',
  'name: Ada',
  'ort: London',
  '---',
  '',
  'Freier Text über Ada.',
  '',
].join('\n');

function lege(wurzel, relativ, text) {
  const pfad = path.join(wurzel, ...relativ.split('/'));
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

async function bereich() {
  const wurzel = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-karte-zwei-')));
  wurzeln.push(wurzel);
  const autoren = lege(wurzel, 'Autoren/Autoren.md', AUTOREN);
  const ada = lege(wurzel, 'Autoren/Ada.md', ADA);
  let stand = backlinks.backlinksFor(ada, BESITZER, wurzel);
  for (let i = 0; i < 500 && stand.status === 'indexing'; i++) {
    await new Promise((r) => setTimeout(r, 10));
    stand = backlinks.backlinksFor(ada, BESITZER, wurzel);
  }
  expect(stand.status).toBe('ready');
  const entry = store.indexes.get(wurzel);
  if (entry.watcher && entry.watcher.bereit) await entry.watcher.bereit;
  const ordner = path.dirname(autoren);
  return {
    wurzel,
    autoren,
    ada,
    entry,
    karten: () =>
      fs
        .readdirSync(ordner)
        .filter((n) => n.endsWith('.md') && n !== 'Autoren.md')
        .sort(),
    lies: (name) => fs.readFileSync(path.join(ordner, name), 'utf8'),
    zahl: () => zahlDerKarteikarten(entry).get(pathCompareKey(autoren)) || 0,
  };
}

function schnittstelle(b) {
  const leseKonfig = async () => undefined;
  const sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig });
  return erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      leseKonfig,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
    }),
    pruefNaht: erzeugePruefNaht({
      regeln: [schluesselRegel],
      tabellenSicht: () => ({
        status: 'ready',
        sicht: { dbKindsPerFile: new Map([[b.autoren, ['table']]]) },
      }),
      fsp: fs.promises,
    }),
    erweiterungAktiv: () => true,
    jetzt: () => '2026-12-16T08:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [20, 50, 100, 200],
  });
}

// Die Anweisung von «Neue Karteikarte» (karteikarte-anlegen.js).
const neu = (s, b, name) =>
  s.fuehreAuftragAus(b.wurzel, {
    anweisungen: [
      {
        tabelle: 'Autoren/Autoren.md',
        art: 'create',
        karteikarte: { name },
        pflichtAussetzen: true,
      },
    ],
  });

describe('«Neue Karteikarte» ein zweites Mal mit demselben Namen (4T-002529)', () => {
  it('weist das zweite Anlegen ab und lässt die inzwischen gefüllte Karteikarte zeichengleich', async () => {
    const b = await bereich();
    const s = schnittstelle(b);
    expect((await neu(s, b, 'Grace')).ok).toBe(true);
    const gefuellt = b.lies('Grace.md').replace('ort:', 'ort: New York') + '\nText.\n';
    fs.writeFileSync(path.join(path.dirname(b.autoren), 'Grace.md'), gefuellt, 'utf8');
    const zweites = await neu(s, b, 'Grace');
    expect(zweites.code).toBe('auftragKarteiDateiVorhanden');
    expect(b.karten()).toEqual(['Ada.md', 'Grace.md']);
    expect(b.lies('Grace.md')).toBe(gefuellt);
    expect(fs.readFileSync(b.autoren, 'utf8')).toContain('lastId: 2');
  });

  it('lässt ein gewöhnliches Dokument gleichen Namens unberührt', async () => {
    const b = await bereich();
    lege(b.wurzel, 'Autoren/Grace.md', '# Meine Notizen\n');
    const ergebnis = await neu(schnittstelle(b), b, 'Grace');
    expect(ergebnis.code).toBe('auftragKarteiDateiVorhanden');
    expect(b.lies('Grace.md')).toBe('# Meine Notizen\n');
  });

  it('überschreibt auch bei anderer Groß- und Kleinschreibung nichts', async () => {
    const b = await bereich();
    const ergebnis = await neu(schnittstelle(b), b, 'ADA');
    expect(b.lies('Ada.md')).toBe(ADA);
    // Unter Windows ist es dieselbe Datei, unter Linux eine zweite.
    if (process.platform === 'win32') {
      expect(ergebnis.code).toBe('auftragKarteiDateiVorhanden');
      expect(b.karten()).toEqual(['Ada.md']);
    }
  });

  it('legt bei zwei gleichzeitigen Anlegen aus zwei Programmen genau eine Karteikarte an', async () => {
    const b = await bereich();
    const ergebnisse = await Promise.all([
      neu(schnittstelle(b), b, 'Grace'),
      neu(schnittstelle(b), b, 'Grace'),
    ]);
    expect(ergebnisse.map((e) => e.ok).sort()).toEqual([false, true]);
    expect(b.karten()).toEqual(['Ada.md', 'Grace.md']);
    expect(b.lies('Grace.md')).toContain('db-record: r-00002');
  });

  // Ob der Index beim Antworten schon nachgezogen ist, hängt am Zeitverhalten
  // und ist keine Zusage; zugesagt ist, dass er ohne weiteren Anstoß nachzieht.
  it('der Index zählt die neue Karteikarte nach dem Antworten von selbst', async () => {
    const b = await bereich();
    const s = schnittstelle(b);
    expect(b.zahl()).toBe(1);
    expect((await neu(s, b, 'Grace')).ok).toBe(true);
    await vi.waitFor(() => expect(b.zahl()).toBe(2), { timeout: 10_000, interval: 10 });
  });
});

// 4T-003262: «André» mit fertigem Akzent-Zeichen (NFC) und mit «e» plus
// Akzent (NFD) sieht gleich aus; für das Dateisystem sind es zwei Dateien.
describe('Gleicher Name in anderer Zeichen-Zerlegung (4T-003262)', () => {
  const NFC = 'André'.normalize('NFC');
  const NFD = 'André'.normalize('NFD');
  const karte = (name) => ADA.replace('r-00001', 'r-00007').replace('name: Ada', `name: ${name}`);

  it.each([
    ['zerlegt vorhanden, fertig eingegeben', NFD, NFC],
    ['fertig vorhanden, zerlegt eingegeben', NFC, NFD],
  ])('%s: keine zweite Karteikarte, die vorhandene bleibt zeichengleich', async (_f, da, ein) => {
    const b = await bereich();
    lege(b.wurzel, `Autoren/${da}.md`, karte(da));
    const ergebnis = await neu(schnittstelle(b), b, ein);
    expect(ergebnis.code).toBe('auftragKarteiDateiVorhanden');
    expect(b.karten()).toEqual(['Ada.md', `${da}.md`]);
    expect(b.lies(`${da}.md`)).toBe(karte(da));
  });

  it('zwei Anlagen desselben Auftrags in beiden Schreibweisen: abgewiesen, keine Datei', async () => {
    const b = await bereich();
    const anlegen = (name) => ({
      tabelle: 'Autoren/Autoren.md',
      art: 'create',
      karteikarte: { name },
      pflichtAussetzen: true,
    });
    const ergebnis = await schnittstelle(b).fuehreAuftragAus(b.wurzel, {
      anweisungen: [anlegen(NFC), anlegen(NFD)],
    });
    expect(ergebnis.code).toBe('auftragKarteiDateiVorhanden');
    expect(b.karten()).toEqual(['Ada.md']);
  });

  it('Gegenprobe: «Andre» ohne Akzent wird neben «André» angelegt', async () => {
    const b = await bereich();
    lege(b.wurzel, `Autoren/${NFD}.md`, karte(NFD));
    expect((await neu(schnittstelle(b), b, 'Andre')).ok).toBe(true);
    expect(b.karten()).toEqual(['Ada.md', 'Andre.md', `${NFD}.md`].sort());
  });

  it('der eingegebene Name bleibt, wie er ist', async () => {
    const b = await bereich();
    expect((await neu(schnittstelle(b), b, NFD)).ok).toBe(true);
    expect(b.karten()).toEqual(['Ada.md', `${NFD}.md`]);
  });
});

// Die echten Kanäle über der echten Schnittstelle und dem echten Index, wie das
// Fenster sie ruft: der Auftrag und unmittelbar danach der Überblick.
function kanaele(b, backlinksFassade = backlinks) {
  const handler = {};
  registerDatabaseIpc((kanal, fn) => (handler[kanal] = fn), {
    areaRootForEvent: () => b.wurzel,
    backlinks: backlinksFassade,
    isMarkdownPath: (p) => p.endsWith('.md'),
    schreibSchnittstelle: schnittstelle(b),
    datenbankAktiv: () => true,
  });
  const event = { sender: { id: 7 } };
  return {
    auftrag: (anweisung) =>
      handler['database:auftrag'](event, {
        auftrag: { anweisungen: [{ tabelle: b.autoren, art: 'create', ...anweisung }] },
      }),
    zahl: async () => {
      const ueberblick = await handler['database:overview'](event, {});
      return ueberblick.tabellen.find((t) => t.name === 'Autoren').karteikarten;
    },
  };
}

describe('Die Übersicht fragt unmittelbar nach der Antwort des Auftrags (4T-002529, AK2)', () => {
  it('nach «Neue Karteikarte» nennt der Überblick sofort die neue Zahl', async () => {
    const b = await bereich();
    const k = kanaele(b);
    expect(await k.zahl()).toBe(1);
    const antwort = await k.auftrag({ karteikarte: { name: 'Grace' }, pflichtAussetzen: true });
    expect(antwort.ok).toBe(true);
    expect(await k.zahl()).toBe(2);
  });

  it('nach «Als Karteikarte aufnehmen» nennt der Überblick sofort die neue Zahl', async () => {
    const b = await bereich();
    const notiz = lege(b.wurzel, 'Autoren/Notiz.md', '# Notiz\n');
    const k = kanaele(b);
    const antwort = await k.auftrag({ karteikarte: { aufnehmen: notiz } });
    expect(antwort.ok).toBe(true);
    expect(await k.zahl()).toBe(2);
  });

  it('die spätere Meldung des Beobachters zählt die Karteikarte nicht doppelt', async () => {
    const b = await bereich();
    const k = kanaele(b);
    await k.auftrag({ karteikarte: { name: 'Grace' }, pflichtAussetzen: true });
    await new Promise((r) => setTimeout(r, 1500));
    expect(await k.zahl()).toBe(2);
  });

  it('ein Fehler beim Nachtragen macht aus dem gelungenen Anlegen keine Abweisung', async () => {
    const b = await bereich();
    const trageDateienNach = vi.fn(() => {
      throw new Error('Index nicht erreichbar');
    });
    const k = kanaele(b, { ...backlinks, trageDateienNach });
    const antwort = await k.auftrag({ karteikarte: { name: 'Grace' }, pflichtAussetzen: true });
    expect(trageDateienNach).toHaveBeenCalledTimes(1);
    expect(antwort.ok).toBe(true);
    expect(b.karten()).toEqual(['Ada.md', 'Grace.md']);
  });

  it('ein abgewiesener Auftrag und ein Auftrag ohne Karteikarte tragen nichts nach', async () => {
    const b = await bereich();
    const trageDateienNach = vi.fn(() => true);
    const k = kanaele(b, { ...backlinks, trageDateienNach });
    expect((await k.auftrag({ karteikarte: { name: 'Ada' }, pflichtAussetzen: true })).ok).toBe(
      false,
    );
    const geaendert = await k.auftrag({
      art: 'update',
      id: 'r-00001',
      werte: { ort: 'Paris' },
      erwartet: { ort: 'London' },
    });
    expect(geaendert.ok).toBe(true);
    expect(trageDateienNach).not.toHaveBeenCalled();
  });
});
