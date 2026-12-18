// 4T-002769 (Epic 3E-000269, Entwurf A5, A8, A9, A11): Die zwei Kanäle des
// Ausgebens einer Datenbank als Paket, am echten Handler, mit einer Attrappe des
// Speichern-Dialogs und echten Dateien in Temp-Ordnern.
//
// **Gemessen wird an der geschriebenen Paket-Datei** und am Steckbrief des
// Erstellers auf der Platte, nicht an einem Zwischenstand: Das Paket wird mit
// dem Leser des Archiv-Bausteins zurückgelesen, der Steckbrief Byte für Byte
// gegen den erwarteten Text gehalten.
//
// Die Sicht des Index entsteht am echten Verzeichnis-Scan (`sichtVon`); nach
// einer Änderung am Bereich liest der Fall sie neu, wie es der Index täte.
//
// Abgedeckt: Tor der Erweiterung und Form der Eingabe, Wahl-Liste, veraltete
// Signatur, ungespeicherte Dateien und ungespeicherter Steckbrief, regelwidrige
// Daten ohne und mit Bestätigung, verletzte Grenzen, Abbrechen im Dialog,
// erstes und zweites Ausgeben, Pfade außerhalb der Liste, Scheitern beim
// Schreiben von Steckbrief und Paket, Vorgabe-Name im Dialog, Brücke.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  registerDatabasePaketExportIpc,
  PAKET_AUSGABE_CODES,
  dateinamenTeil,
} from '../../src/main/ipc/database-paket-export.js';
import { lesePaketDatei } from '../../src/main/paket/paket-datei.js';
import { datenbankBruecke } from '../../src/main/preload-datenbank.js';
import { tForLocale } from '../../src/main/menu/menu-dict.js';
import { paketEndungen } from '../../src/shared/database/paket-positivliste.js';
import {
  lesePaketAngaben,
  schreibePaketAngaben,
  steckbriefOhneZuordnung,
} from '../../src/shared/database/paket-steckbrief.js';
import { PAKET_ENDUNG } from '../../src/shared/paket/paket-beschreibung.js';
import { ART_UPDATE, baueBeleg, anfuegeText } from '../../src/shared/database/change-record.js';
import {
  raeumeAuf,
  bereich,
  bibliothek,
  lege,
  sichtVon,
  bytesVon,
  STECKBRIEF,
} from './paket-bereich-helfer.js';

afterEach(() => raeumeAuf());

const ALLE = ['Library.md', 'Loans.md', 'Personen/Personen.md'];
const WEITERE = ['Notizen/Idee.md', 'Bilder/cover.png'];
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// --- Aufbau des Kanals ------------------------------------------------------

/**
 * Registriert beide Kanäle gegen einen Bereich.
 *
 * @param {object} p
 * @param {string} p.wurzel Bereichs-Wurzel.
 * @param {boolean|null} [p.aktiv] Tor der Erweiterung; null lässt es weg.
 * @param {string} [p.ziel] Was der Speichern-Dialog liefert.
 * @param {boolean} [p.abbrechen] Der Anwender bricht im Dialog ab.
 * @param {Map} [p.puffer] Ungespeicherte Dateien, absoluter Pfad auf Inhalt.
 * @param {Map} [p.geoeffnet] Unverändert geöffnete Dateien (4T-003066); die Schicht
 *   führt sie wie die ungespeicherten, sie sind aber nicht ungespeichert.
 * @param {Function} [p.beimDialog] Läuft, während der Dialog offen ist.
 * @param {Function} [p.ersetzen] Ersatz für den Schreibweg des Steckbriefs.
 * @param {Function} [p.tForWindow] Übersetzung; ohne Angabe der Schlüssel.
 */
async function aufbau({
  wurzel,
  aktiv = true,
  ziel = path.join(bereich(), 'Ausgabe.em4db'),
  abbrechen = false,
  puffer = new Map(),
  geoeffnet = new Map(),
  beimDialog = null,
  ersetzen = null,
  tForWindow = (_fenster, key) => key,
}) {
  const zustand = { sicht: wurzel ? await sichtVon(wurzel) : null };
  const kanaele = new Map();
  const aufrufe = { speichern: [], sichtOptionen: [], anstoss: [] };
  const dialog = {
    showSaveDialog: async (_fenster, optionen) => {
      aufrufe.speichern.push(optionen);
      if (beimDialog) await beimDialog();
      return abbrechen ? { canceled: true } : { canceled: false, filePath: ziel };
    },
  };
  const deps = {
    app: { getName: () => 'EM4me' },
    dialog,
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: (...args) => aufrufe.anstoss.push(args),
      datenbankSicht: (_fenster, _wurzel, optionen) => {
        aufrufe.sichtOptionen.push(optionen);
        return { status: 'ready', sicht: zustand.sicht };
      },
      overlaysUnder: () =>
        puffer.size + geoeffnet.size > 0 ? new Map([...geoeffnet, ...puffer]) : null,
      ungespeichertePfadeUnter: () => [...puffer.keys()],
    },
    fullVersion: () => '1.0.0',
    tForWindow,
  };
  if (aktiv !== null) deps.datenbankAktiv = () => aktiv;
  if (ersetzen) deps.ersetzen = ersetzen;
  registerDatabasePaketExportIpc((kanal, fn) => kanaele.set(kanal, fn), deps);
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  // Die Sicht neu bilden, wie der Index es nach einer Änderung täte.
  const neuGelesen = async () => {
    zustand.sicht = await sichtVon(wurzel);
  };
  return { ruf, aufrufe, ziel, neuGelesen, kanaele };
}

// Erst die Wahl-Liste, dann das Ausgeben mit ihrer Signatur.
async function gibAus(ruf, wahl = {}) {
  const liste = await ruf('database:paketWahl');
  expect(liste.ok).toBe(true);
  return ruf('database:exportPaket', {
    tabellenMitDaten: ALLE,
    weitere: WEITERE,
    aenderungsbelege: 'none',
    bestaetigt: false,
    signatur: liste.signatur,
    ...wahl,
  });
}

async function lesePaket(ziel, belegeReisenMit = false) {
  const erlaubteEndungen = [...paketEndungen({ belegeReisenMit })];
  const gelesen = await lesePaketDatei(ziel, { erlaubteEndungen });
  expect(gelesen.ok).toBe(true);
  expect(gelesen.inhalt.pruefeAlle()).toEqual({ ok: true });
  const text = (pfad) => {
    const datei = gelesen.inhalt.lies(pfad);
    expect(datei.ok).toBe(true);
    return Buffer.from(datei.daten).toString('utf8');
  };
  return { ...gelesen.inhalt, text };
}

// --- Tor und Form -------------------------------------------------------------

describe('Paket ausgeben: Tor der Erweiterung und Form der Eingabe (4T-002769, A11)', () => {
  it('beide Kanäle weisen bei ausgeschalteter Erweiterung ab, ohne Dialog und ohne Schreiben', async () => {
    for (const aktiv of [false, null]) {
      const { wurzel, pfade } = bibliothek();
      const { ruf, aufrufe, ziel } = await aufbau({ wurzel, aktiv });
      expect(await ruf('database:paketWahl')).toEqual({ ok: false, code: 'unavailable' });
      const antwort = await ruf('database:exportPaket', {
        tabellenMitDaten: ALLE,
        weitere: [],
        aenderungsbelege: 'none',
        bestaetigt: true,
        signatur: 'x',
      });
      expect(antwort).toEqual({ ok: false, code: 'unavailable' });
      expect(aufrufe.speichern).toEqual([]);
      // Nicht einmal der Index wird angestoßen.
      expect(aufrufe.anstoss).toEqual([]);
      expect(fs.existsSync(ziel)).toBe(false);
      expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(STECKBRIEF);
    }
  });

  it('weist eine Eingabe ohne Form ab, bevor etwas gelesen wird', async () => {
    const { wurzel } = bibliothek();
    const { ruf, aufrufe } = await aufbau({ wurzel });
    const gut = {
      tabellenMitDaten: [],
      weitere: [],
      aenderungsbelege: 'none',
      bestaetigt: false,
      signatur: 'abc',
    };
    for (const params of [
      undefined,
      'x',
      [],
      { ...gut, signatur: '' },
      { ...gut, signatur: 7 },
      { ...gut, tabellenMitDaten: 'Library.md' },
      { ...gut, weitere: [1] },
      { ...gut, aenderungsbelege: 'all' },
      { ...gut, aenderungsbelege: undefined },
      { ...gut, aenderungsbelege: 'Full' },
      { ...gut, aenderungsbelege: true },
      { ...gut, bestaetigt: 'ja' },
    ])
      expect(await ruf('database:exportPaket', params)).toEqual({ ok: false, code: 'unavailable' });
    expect(await ruf('database:paketWahl', 'x')).toEqual({ ok: false, code: 'unavailable' });
    expect(aufrufe.sichtOptionen).toEqual([]);
    expect(aufrufe.speichern).toEqual([]);
  });

  it('hält den Katalog der Codes geschlossen', () => {
    expect(Object.isFrozen(PAKET_AUSGABE_CODES)).toBe(true);
    for (const [schluessel, wert] of Object.entries(PAKET_AUSGABE_CODES))
      expect(wert).toBe(schluessel);
  });
});

// --- Wahl-Liste ---------------------------------------------------------------

describe('Paket ausgeben: die Wahl-Liste (4T-002769, A8)', () => {
  it('nennt Name, Versions-Text, nächsten Stand, Tabellen und weitere Dateien, alle Pfade relativ', async () => {
    const { wurzel } = bibliothek();
    const { ruf, aufrufe } = await aufbau({ wurzel });
    const liste = await ruf('database:paketWahl');
    expect(liste).toEqual({
      ok: true,
      signatur: expect.stringMatching(/^[0-9a-f]{64}$/),
      name: 'Library',
      schemaVersion: '1.0',
      naechsterStand: 1,
      steckbrief: 'Library Database.md',
      tabellen: [
        { name: 'Library', pfad: 'Library.md', datensaetze: 3, form: 'tabelle' },
        { name: 'Loans', pfad: 'Loans.md', datensaetze: 1, form: 'tabelle' },
        { name: 'Personen', pfad: 'Personen/Personen.md', datensaetze: 2, form: 'kartei' },
      ],
      masken: ['Library Form.md'],
      abfragen: ['Bücherliste.md'],
      weitere: [
        { pfad: 'Bilder/cover.png', art: 'bild' },
        { pfad: 'Notizen/Idee.md', art: 'dokument' },
      ],
      ungespeichert: [],
      steckbriefUngespeichert: false,
    });
    // Ohne Kennung im Steckbrief steht keine in der Liste.
    expect('kennung' in liste).toBe(false);
    // Kein absoluter Pfad und kein Teil der Bereichs-Wurzel verlässt den Kanal.
    expect(JSON.stringify(liste)).not.toContain(path.basename(wurzel));
    // Gelesen wird der gespeicherte Stand, der Index wird für das Fenster angestoßen.
    expect(aufrufe.sichtOptionen).toEqual([{ ohnePuffer: true }]);
    expect(aufrufe.anstoss).toEqual([[null, '7:database', wurzel]]);
  });

  it('gibt bei gleichem Stand dieselbe Signatur und bei geändertem Stand eine andere', async () => {
    const { wurzel, pfade } = bibliothek();
    const { ruf, neuGelesen } = await aufbau({ wurzel });
    const erste = (await ruf('database:paketWahl')).signatur;
    expect((await ruf('database:paketWahl')).signatur).toBe(erste);
    fs.appendFileSync(pfade.segment, '\n');
    await neuGelesen();
    expect((await ruf('database:paketWahl')).signatur).not.toBe(erste);
  });

  it('nennt ungespeicherte Dateien nur, wenn sie ins Paket gingen oder zur Wahl stehen', async () => {
    const { wurzel, pfade } = bibliothek();
    const puffer = new Map([
      [pfade.loans, null],
      [pfade.idee, null],
      // Nicht Teil der Datenbank und nicht zur Wahl: bleibt draußen.
      [pfade.text, null],
      [path.join(bereich(), 'Fremd.md'), null],
    ]);
    const { ruf } = await aufbau({ wurzel, puffer });
    const liste = await ruf('database:paketWahl');
    expect(liste.ungespeichert).toEqual(['Loans.md', 'Notizen/Idee.md']);
    expect(liste.steckbriefUngespeichert).toBe(false);
  });

  it('hat ein eigenes Merkmal für den ungespeicherten Steckbrief', async () => {
    const { wurzel, pfade } = bibliothek();
    const { ruf } = await aufbau({ wurzel, puffer: new Map([[pfade.steckbrief, null]]) });
    const liste = await ruf('database:paketWahl');
    expect(liste.ungespeichert).toEqual(['Library Database.md']);
    expect(liste.steckbriefUngespeichert).toBe(true);
  });

  it('nimmt den Namen aus der Sprach-Zuordnung in der Rückfall-Sprache, sonst den Dateinamen', async () => {
    const { wurzel, pfade } = bibliothek();
    const zuordnung = STECKBRIEF.replace(
      '  name: Library',
      '  name:\n    de: Bibliothek\n    en: Library',
    );
    // Mit ausdrücklicher Rückfall-Sprache gilt sie.
    fs.writeFileSync(
      pfade.steckbrief,
      zuordnung.replace(
        '  defaultRole: assistant',
        '  defaultRole: assistant\n  fallbackLocale: en',
      ),
    );
    const { ruf, neuGelesen } = await aufbau({ wurzel });
    expect(await ruf('database:paketWahl')).toMatchObject({ ok: true, name: 'Library' });

    // Ohne sie die erste Sprache der Beschriftung.
    fs.writeFileSync(pfade.steckbrief, zuordnung);
    await neuGelesen();
    expect(await ruf('database:paketWahl')).toMatchObject({ ok: true, name: 'Bibliothek' });

    // Ohne Namen der Name der Steckbrief-Datei, ohne Versions-Text ein leerer.
    fs.writeFileSync(
      pfade.steckbrief,
      STECKBRIEF.replace('  name: Library\n', '').replace('  schemaVersion: "1.0"\n', ''),
    );
    await neuGelesen();
    const ohne = await ruf('database:paketWahl');
    expect(ohne).toMatchObject({ ok: true, name: 'Library Database', schemaVersion: '' });
  });

  it('weist einen Bereich mit mehr als einem Steckbrief ab und nennt alle relativ', async () => {
    const { wurzel } = bibliothek({ zweiterSteckbrief: true });
    const { ruf } = await aufbau({ wurzel });
    const erwartet = {
      ok: false,
      code: 'mehrereSteckbriefe',
      pfade: ['Library Database.md', 'Zz Archiv/Zweiter Steckbrief.md'],
    };
    expect(await ruf('database:paketWahl')).toEqual(erwartet);
    const antwort = await ruf('database:exportPaket', {
      tabellenMitDaten: [],
      weitere: [],
      aenderungsbelege: 'none',
      bestaetigt: false,
      signatur: 'x',
    });
    expect(antwort).toEqual(erwartet);
  });

  it('meldet einen Bereich ohne Steckbrief und ein Fenster ohne Bereich', async () => {
    const wurzel = bereich();
    lege(wurzel, 'Notiz.md', '# Notiz\n');
    const { ruf } = await aufbau({ wurzel });
    expect(await ruf('database:paketWahl')).toEqual({ ok: false, code: 'keineDatenbank' });

    const ohneBereich = await aufbau({ wurzel: null });
    expect(await ohneBereich.ruf('database:paketWahl')).toEqual({
      ok: false,
      code: 'unavailable',
    });
  });
});

// --- Signatur und ungespeicherter Steckbrief --------------------------------------

describe('Paket ausgeben: veralteter Stand und ungespeicherter Steckbrief (4T-002769, A8)', () => {
  it('weist eine veraltete Signatur ab, ohne Dialog und ohne Schreiben', async () => {
    const { wurzel, pfade } = bibliothek();
    const { ruf, aufrufe, ziel, neuGelesen } = await aufbau({ wurzel });
    const liste = await ruf('database:paketWahl');
    // Eine Karteikarte ändert sich auf der Platte, der Index sieht es.
    fs.writeFileSync(pfade.alan, fs.readFileSync(pfade.alan, 'utf8').replace('Wilmslow', 'Bath'));
    await neuGelesen();
    const antwort = await ruf('database:exportPaket', {
      tabellenMitDaten: ALLE,
      weitere: [],
      aenderungsbelege: 'none',
      bestaetigt: false,
      signatur: liste.signatur,
    });
    expect(antwort).toEqual({ ok: false, code: 'standGeaendert' });
    expect(aufrufe.speichern).toEqual([]);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(STECKBRIEF);
  });

  it('weist ab, wenn ein weiteres Dokument hinzukommt', async () => {
    const { wurzel } = bibliothek();
    const { ruf, neuGelesen } = await aufbau({ wurzel });
    const liste = await ruf('database:paketWahl');
    lege(wurzel, 'Notizen/Neu.md', '# Neu\n');
    await neuGelesen();
    const antwort = await ruf('database:exportPaket', {
      tabellenMitDaten: [],
      weitere: [],
      aenderungsbelege: 'none',
      bestaetigt: false,
      signatur: liste.signatur,
    });
    expect(antwort).toEqual({ ok: false, code: 'standGeaendert' });
  });

  it('hält bei ungespeichertem Steckbrief an, ohne Dialog und ohne Schreiben', async () => {
    const { wurzel, pfade } = bibliothek();
    const puffer = new Map([[pfade.steckbrief, null]]);
    const { ruf, aufrufe, ziel } = await aufbau({ wurzel, puffer });
    const antwort = await gibAus(ruf);
    expect(antwort).toEqual({ ok: false, code: 'steckbriefUngespeichert' });
    expect(aufrufe.speichern).toEqual([]);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(STECKBRIEF);
  });

  // 4T-003066 (Auflage der Abnahme 002): Seit 4T-002812 meldet jedes geöffnete
  // Dokument seinen Stand. Ein nur geöffneter Steckbrief hält nicht an.
  it('4T-003066: ein nur geöffneter Steckbrief ist nicht ungespeichert', async () => {
    const { wurzel, pfade } = bibliothek();
    const geoeffnet = new Map([
      [pfade.steckbrief, null],
      [pfade.loans, null],
    ]);
    const { ruf, ziel } = await aufbau({ wurzel, geoeffnet });
    const liste = await ruf('database:paketWahl');
    expect(liste.ungespeichert).toEqual([]);
    expect(liste.steckbriefUngespeichert).toBe(false);
    const antwort = await gibAus(ruf, { weitere: [] });
    expect(antwort.ok).toBe(true);
    expect(fs.existsSync(ziel)).toBe(true);
  });

  it('lässt eine andere ungespeicherte Datei durch und gibt den gespeicherten Stand aus', async () => {
    const { wurzel, pfade } = bibliothek();
    const puffer = new Map([[pfade.loans, null]]);
    const { ruf, ziel } = await aufbau({ wurzel, puffer });
    const antwort = await gibAus(ruf, { weitere: [] });
    expect(antwort.ok).toBe(true);
    const paket = await lesePaket(ziel);
    expect(paket.text('Loans.md')).toBe(fs.readFileSync(pfade.loans, 'utf8'));
  });

  it('prüft den Steckbrief nach dem Dialog erneut: geändert oder ungespeichert hält an', async () => {
    // Geändert auf der Platte, während der Dialog offen ist.
    {
      const { wurzel, pfade } = bibliothek();
      const fremd = `${STECKBRIEF}Nachtrag.\n`;
      const { ruf, ziel } = await aufbau({
        wurzel,
        beimDialog: () => fs.writeFileSync(pfade.steckbrief, fremd),
      });
      expect(await gibAus(ruf)).toEqual({ ok: false, code: 'standGeaendert' });
      expect(fs.existsSync(ziel)).toBe(false);
      expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(fremd);
    }
    // Im Editor geändert, während der Dialog offen ist.
    {
      const { wurzel, pfade } = bibliothek();
      const puffer = new Map();
      const { ruf, ziel } = await aufbau({
        wurzel,
        puffer,
        beimDialog: () => puffer.set(pfade.steckbrief, null),
      });
      expect(await gibAus(ruf)).toEqual({ ok: false, code: 'steckbriefUngespeichert' });
      expect(fs.existsSync(ziel)).toBe(false);
      expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(STECKBRIEF);
    }
  });
});

// --- Prüfung vor dem Schreiben --------------------------------------------------

describe('Paket ausgeben: Befunde und Grenzen (4T-002769, A7)', () => {
  it('verlangt bei regelwidrigen Daten die Bestätigung, ohne Dialog und ohne Schreiben', async () => {
    const { wurzel, pfade } = bibliothek();
    const { ruf, aufrufe, ziel } = await aufbau({ wurzel });
    // Loans mit Daten verweist auf Library und Personen ohne Daten.
    const antwort = await gibAus(ruf, { tabellenMitDaten: ['Loans.md'] });
    expect(antwort).toMatchObject({
      ok: false,
      code: 'bestaetigungNoetig',
      pruefung: { regelwidrig: 1, befundeGesamt: 2 },
    });
    expect(Object.keys(antwort.pruefung).sort()).toEqual(
      ['befundeGesamt', 'regelwidrig', 'tabellen', 'uebrige'].sort(),
    );
    const loans = antwort.pruefung.tabellen.find((t) => t.name === 'Loans');
    expect(loans).toMatchObject({ mitDaten: true, regelwidrig: 1, pfad: 'Loans.md' });
    expect(aufrufe.speichern).toEqual([]);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(STECKBRIEF);
  });

  it('gibt mit Bestätigung trotz der Befunde aus', async () => {
    const { wurzel } = bibliothek();
    const { ruf, ziel } = await aufbau({ wurzel });
    const antwort = await gibAus(ruf, { tabellenMitDaten: ['Loans.md'], bestaetigt: true });
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht).toMatchObject({ tabellenMitDaten: 1, tabellenOhneDaten: 2 });
    const paket = await lesePaket(ziel);
    expect(paket.beschreibung.data.tables).toEqual(['Loans']);
  });

  it('weist einen Inhalt ab, der eine Grenze verletzt, auch mit Bestätigung', async () => {
    const { wurzel, pfade } = bibliothek();
    // Ein Dateiname in zerlegter Unicode-Form: auf der Platte zulässig, im Paket nicht.
    const zerlegt = 'Notizen/U\u0308bung.md';
    lege(wurzel, zerlegt, '# Übung\n');
    const { ruf, aufrufe, ziel } = await aufbau({ wurzel });
    const liste = await ruf('database:paketWahl');
    expect(liste.weitere.map((w) => w.pfad)).toContain(zerlegt);
    const antwort = await ruf('database:exportPaket', {
      tabellenMitDaten: [],
      weitere: [zerlegt],
      aenderungsbelege: 'none',
      bestaetigt: true,
      signatur: liste.signatur,
    });
    expect(antwort).toMatchObject({ ok: false, code: 'grenzen', grund: 'paketPfad' });
    expect(aufrufe.speichern).toEqual([]);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(STECKBRIEF);
  });
});

// --- Pfade außerhalb der Liste ------------------------------------------------------

describe('Paket ausgeben: kein Pfad außerhalb der Liste (4T-002769, A8)', () => {
  it('weist jede Wahl ab, die die Wahl-Liste nicht angeboten hat', async () => {
    const { wurzel, pfade } = bibliothek();
    const draussen = path.join(bereich(), 'Fremd.md');
    fs.writeFileSync(draussen, '# Fremd\n');
    const { ruf, aufrufe, ziel } = await aufbau({ wurzel });
    for (const wahl of [
      { weitere: ['Notizen/Plan.txt'] },
      { weitere: ['Area_Database.mdda'] },
      { weitere: ['.versteckt.md'] },
      { weitere: ['../Fremd.md'] },
      { weitere: [draussen] },
      { weitere: ['Library.md'] },
      { tabellenMitDaten: ['Notizen/Idee.md'] },
      { tabellenMitDaten: ['Fehlt.md'] },
    ]) {
      const antwort = await gibAus(ruf, { tabellenMitDaten: [], weitere: [], ...wahl });
      expect(antwort.ok).toBe(false);
      expect(antwort.code).toBe('wahlUnbekannt');
      // Die Antwort nennt keinen absoluten Pfad.
      expect(typeof antwort.pfad === 'string' ? path.isAbsolute(antwort.pfad) : false).toBe(false);
    }
    expect(aufrufe.speichern).toEqual([]);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(STECKBRIEF);
  });
});

// --- Dialog -------------------------------------------------------------------

describe('Paket ausgeben: der Speichern-Dialog (4T-002769, A5)', () => {
  it('bietet <Name>-<Stand> im Ordner oberhalb der Bereichs-Wurzel an, mit Titel und Filter', async () => {
    const { wurzel } = bibliothek();
    const { ruf, aufrufe } = await aufbau({ wurzel, abbrechen: true });
    await gibAus(ruf);
    expect(aufrufe.speichern).toHaveLength(1);
    expect(aufrufe.speichern[0]).toEqual({
      title: 'database.paketExport.title',
      defaultPath: path.join(path.dirname(path.resolve(wurzel)), `Library-1${PAKET_ENDUNG}`),
      filters: [
        { name: 'database.paketExport.filterPaket', extensions: ['em4db'] },
        { name: 'dialog.filterAll', extensions: ['*'] },
      ],
    });
  });

  it('säubert den Namen für den Dateinamen', async () => {
    const { wurzel, pfade } = bibliothek();
    fs.writeFileSync(pfade.steckbrief, STECKBRIEF.replace('name: Library', 'name: "A/B: C?. "'));
    const { ruf, aufrufe } = await aufbau({ wurzel, abbrechen: true });
    await gibAus(ruf);
    expect(path.basename(aufrufe.speichern[0].defaultPath)).toBe(`A_B_ C_-1${PAKET_ENDUNG}`);
  });

  it('dateinamenTeil ersetzt verbotene Zeichen und kürzt das Ende', () => {
    expect(dateinamenTeil('Kunden')).toBe('Kunden');
    expect(dateinamenTeil('a\\b/c<d>e:f"g|h?i*j')).toBe('a_b_c_d_e_f_g_h_i_j');
    expect(dateinamenTeil('x\u0001y\u007f')).toBe('x_y_');
    expect(dateinamenTeil('  Name. . ')).toBe('Name');
    expect(dateinamenTeil('Größe')).toBe('Größe');
    expect(dateinamenTeil('...')).toBe(null);
    expect(dateinamenTeil('')).toBe(null);
  });

  it('trägt Titel und Filter in der Sprache des Fensters', async () => {
    const titel = [];
    for (const sprache of ['de', 'en', 'fr', 'es', 'it']) {
      const { wurzel } = bibliothek();
      const { ruf, aufrufe } = await aufbau({
        wurzel,
        abbrechen: true,
        tForWindow: (_fenster, key) => tForLocale(sprache, key),
      });
      await gibAus(ruf);
      const { title, filters } = aufrufe.speichern[0];
      expect(title).not.toBe('database.paketExport.title');
      expect(filters[0].name).not.toBe('database.paketExport.filterPaket');
      titel.push(title);
    }
    expect(titel[0]).toBe('Datenbank als Paket ausgeben');
    expect(new Set(titel).size).toBe(5);
  });

  it('lässt beim Abbrechen alles unberührt: Steckbrief Byte für Byte, keine Datei', async () => {
    const { wurzel, pfade } = bibliothek();
    const vorher = bytesVon(pfade.steckbrief);
    const { ruf, ziel } = await aufbau({ wurzel, abbrechen: true });
    expect(await gibAus(ruf)).toEqual({ ok: false, code: 'abgebrochen' });
    expect(bytesVon(pfade.steckbrief).equals(vorher)).toBe(true);
    expect(fs.existsSync(ziel)).toBe(false);
    // Der nächste Stand ist weiter 1.
    expect((await ruf('database:paketWahl')).naechsterStand).toBe(1);
  });
});

// --- Ausgeben -------------------------------------------------------------------

describe('Paket ausgeben: erstes und zweites Ausgeben (4T-002769, A5, A9)', () => {
  it('vergibt beim ersten Ausgeben eine Kennung und Stand 1, in Steckbrief und Beschreibung', async () => {
    const { wurzel, pfade } = bibliothek();
    const { ruf, ziel, neuGelesen } = await aufbau({ wurzel });
    const antwort = await gibAus(ruf);
    expect(antwort.ok).toBe(true);
    const { kennung } = antwort.bericht;
    expect(kennung).toMatch(UUID_V4);
    expect(antwort.bericht).toEqual({
      pfad: ziel,
      datei: path.basename(ziel),
      kennung,
      stand: 1,
      tabellenMitDaten: 3,
      tabellenOhneDaten: 0,
      datensaetze: 6,
      weitereDokumente: 1,
      bilder: 1,
      aenderungsbelege: 'none',
      zuordnungNichtEnthalten: true,
    });

    // Der Steckbrief des Erstellers: genau der alte Text samt Zuordnung, nur
    // zusätzlich Kennung und Stand.
    const ersteller = bytesVon(pfade.steckbrief).toString('utf8');
    expect(ersteller).toBe(schreibePaketAngaben(STECKBRIEF, { id: kennung, revision: 1 }).text);
    expect(ersteller).toContain('    anna: librarian # Leitung');
    expect(lesePaketAngaben(ersteller)).toEqual({ id: kennung, revision: 1 });

    // Das Paket liest sich mit dem Leser des Archiv-Bausteins.
    const paket = await lesePaket(ziel);
    expect(paket.beschreibung).toMatchObject({
      id: kennung,
      revision: 1,
      name: 'Library',
      version: '1.0',
      program: { name: 'EM4me', version: '1.0.0' },
      data: { tables: ['Library', 'Loans', 'Personen'] },
      changeRecords: 'none',
    });
    expect(paket.beschreibung.created).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

    // Der Steckbrief im Paket: ohne Zuordnung, mit derselben Kennung und demselben Stand.
    const imPaket = paket.text('Library Database.md');
    const ohne = steckbriefOhneZuordnung(STECKBRIEF);
    expect(imPaket).toBe(schreibePaketAngaben(ohne.text, { id: kennung, revision: 1 }).text);
    expect(imPaket).not.toContain('users');
    expect(imPaket).not.toContain('anna');
    expect(lesePaketAngaben(imPaket)).toEqual({ id: kennung, revision: 1 });

    // Die übrigen Dateien Byte für Byte wie auf der Platte; keine Betriebs-Datei.
    expect(paket.text('Library•part-00002.md')).toBe(fs.readFileSync(pfade.segment, 'utf8'));
    expect(paket.text('Personen/Alan.md')).toBe(fs.readFileSync(pfade.alan, 'utf8'));
    const bild = paket.lies('Bilder/cover.png');
    expect(Buffer.from(bild.daten).equals(bytesVon(pfade.cover))).toBe(true);
    expect([...paket.pfade].sort()).toEqual(
      [
        'Library Database.md',
        'Library.md',
        'Library•part-00002.md',
        'Loans.md',
        'Personen/Personen.md',
        'Personen/Ada.md',
        'Personen/Alan.md',
        'Library Form.md',
        'Bücherliste.md',
        'Notizen/Idee.md',
        'Bilder/cover.png',
      ].sort(),
    );

    // Die Wahl-Liste kennt jetzt Kennung und nächsten Stand.
    await neuGelesen();
    expect(await ruf('database:paketWahl')).toMatchObject({ kennung, naechsterStand: 2 });
  });

  it('behält beim zweiten Ausgeben die Kennung und zählt den Stand auf 2', async () => {
    const { wurzel, pfade } = bibliothek();
    const erster = await aufbau({ wurzel });
    const eins = await gibAus(erster.ruf);
    expect(eins.ok).toBe(true);

    const zweiter = await aufbau({ wurzel });
    const zwei = await gibAus(zweiter.ruf, { tabellenMitDaten: ['Library.md'], weitere: [] });
    expect(zwei.ok).toBe(true);
    expect(zwei.bericht).toMatchObject({
      kennung: eins.bericht.kennung,
      stand: 2,
      tabellenMitDaten: 1,
      tabellenOhneDaten: 2,
      datensaetze: 3,
      weitereDokumente: 0,
      bilder: 0,
    });
    expect(path.basename(zweiter.aufrufe.speichern[0].defaultPath)).toBe(
      `Library-2${PAKET_ENDUNG}`,
    );
    expect(lesePaketAngaben(bytesVon(pfade.steckbrief).toString('utf8'))).toEqual({
      id: eins.bericht.kennung,
      revision: 2,
    });
    const paket = await lesePaket(zweiter.ziel);
    expect(paket.beschreibung).toMatchObject({
      id: eins.bericht.kennung,
      revision: 2,
      data: { tables: ['Library'] },
    });
    expect(lesePaketAngaben(paket.text('Library Database.md'))).toEqual({
      id: eins.bericht.kennung,
      revision: 2,
    });
  });

  it('weist die Signatur von vor dem ersten Ausgeben danach ab', async () => {
    const { wurzel } = bibliothek();
    const { ruf, neuGelesen } = await aufbau({ wurzel });
    const vorher = (await ruf('database:paketWahl')).signatur;
    expect((await gibAus(ruf)).ok).toBe(true);
    await neuGelesen();
    const antwort = await ruf('database:exportPaket', {
      tabellenMitDaten: [],
      weitere: [],
      aenderungsbelege: 'none',
      bestaetigt: false,
      signatur: vorher,
    });
    expect(antwort).toEqual({ ok: false, code: 'standGeaendert' });
  });
});

// --- Änderungsbelege (4T-002770) ------------------------------------------------

// Eine Beleg-Datei im Schreib-Format der Anwendung.
const belegDatei = (...namen) =>
  namen
    .map(([benutzer, rechner]) =>
      anfuegeText(
        baueBeleg({
          art: ART_UPDATE,
          id: 'r-00001',
          zeitpunkt: '2026-11-22T09:00:00Z',
          vorgang: 3,
          felder: [{ name: 'title', alt: 'A', neu: 'B' }],
          herkunft: { benutzer, rechner },
        }),
      ),
    )
    .join('');

describe('Paket ausgeben: Änderungsbelege (4T-002770, B5, AK1 bis AK3)', () => {
  function mitBelegen() {
    const bereichsDaten = bibliothek();
    const { wurzel } = bereichsDaten;
    lege(wurzel, 'Library.mddl', belegDatei(['anna', 'PC-ANNA'], ['bert', 'PC-BERT']));
    lege(wurzel, 'Personen/Ada.mddl', belegDatei(['anna', 'PC-ANNA']));
    return bereichsDaten;
  }

  it('gibt bei full die Beleg-Dateien unverändert mit und nennt die Variante', async () => {
    const { wurzel } = mitBelegen();
    const { ruf, ziel } = await aufbau({ wurzel });
    const antwort = await gibAus(ruf, { aenderungsbelege: 'full' });
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht.aenderungsbelege).toBe('full');
    expect(antwort.bericht).not.toHaveProperty('ersetztePersonen');
    const paket = await lesePaket(ziel, true);
    expect(paket.beschreibung.changeRecords).toBe('full');
    for (const pfad of ['Library.mddl', 'Personen/Ada.mddl'])
      expect(paket.text(pfad)).toBe(fs.readFileSync(path.join(wurzel, pfad), 'utf8'));
  });

  it('gibt bei anonymized Platzhalter mit, nennt nur die Zahlen und lässt den Ersteller unberührt', async () => {
    const { wurzel } = mitBelegen();
    const vorher = bytesVon(path.join(wurzel, 'Library.mddl'));
    const { ruf, ziel } = await aufbau({ wurzel });
    const antwort = await gibAus(ruf, { aenderungsbelege: 'anonymized' });
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht).toMatchObject({
      aenderungsbelege: 'anonymized',
      ersetztePersonen: 2,
      ersetzteRechner: 2,
    });
    expect(JSON.stringify(antwort)).not.toMatch(/anna|bert|PC-ANNA|PC-BERT/);
    const paket = await lesePaket(ziel, true);
    expect(paket.beschreibung.changeRecords).toBe('anonymized');
    expect(paket.text('Library.mddl')).toContain('| user-2\n| host-2');
    expect(paket.text('Personen/Ada.mddl')).toContain('| user-1\n| host-1');
    for (const pfad of paket.pfade)
      expect(Buffer.from(paket.lies(pfad).daten).toString('utf8')).not.toMatch(/PC-ANNA|bert/);
    expect(bytesVon(path.join(wurzel, 'Library.mddl')).equals(vorher)).toBe(true);
  });

  it('weist Änderungsbelege ohne Tabelle mit Daten ab, ohne Dialog und ohne Schreiben', async () => {
    const { wurzel } = mitBelegen();
    const { ruf, aufrufe, ziel } = await aufbau({ wurzel });
    for (const aenderungsbelege of ['full', 'anonymized'])
      expect(await gibAus(ruf, { tabellenMitDaten: [], aenderungsbelege })).toEqual({
        ok: false,
        code: 'belegeOhneDaten',
      });
    expect(aufrufe.speichern).toEqual([]);
    expect(fs.existsSync(ziel)).toBe(false);
  });

  it('gibt die Abweisungen des Ersetzens mit eigenem Code und relativem Pfad weiter', async () => {
    const { wurzel } = mitBelegen();
    const { ruf, aufrufe, ziel } = await aufbau({ wurzel });
    const wahl = { aenderungsbelege: 'anonymized' };
    lege(wurzel, 'Personen/Ada.mddl', `${belegDatei(['anna', 'PC'])}\n|- kind="update"\n| x\n`);
    expect(await gibAus(ruf, wahl)).toEqual({
      ok: false,
      code: 'belegBeschaedigt',
      pfad: 'Personen/Ada.mddl',
    });
    lege(wurzel, 'Library.mddl', `Notiz von anna\n${belegDatei(['anna', 'PC'])}`);
    lege(wurzel, 'Personen/Ada.mddl', belegDatei(['anna', 'PC']));
    expect(await gibAus(ruf, wahl)).toEqual({
      ok: false,
      code: 'nameAusserhalbDerZellen',
      pfad: 'Library.mddl',
    });
    expect(PAKET_AUSGABE_CODES.belegSelbstpruefung).toBe('belegSelbstpruefung');
    expect(aufrufe.speichern).toEqual([]);
    expect(fs.existsSync(ziel)).toBe(false);
  });
});

// --- Scheitern beim Schreiben ------------------------------------------------------

describe('Paket ausgeben: Scheitern beim Schreiben (4T-002769, A5)', () => {
  it('lässt beim Scheitern der Paket-Datei den hochgezählten Stand stehen', async () => {
    const { wurzel, pfade } = bibliothek();
    // Ein Ziel in einem Ordner, den es nicht gibt.
    const ziel = path.join(bereich(), 'fehlt', 'nie', `Library-1${PAKET_ENDUNG}`);
    const { ruf, neuGelesen } = await aufbau({ wurzel, ziel });
    const antwort = await gibAus(ruf);
    expect(antwort).toMatchObject({
      ok: false,
      code: 'schreibenFehlgeschlagen',
      grund: 'paketNichtSchreibbar',
      stand: 1,
    });
    expect(antwort.kennung).toMatch(UUID_V4);
    expect(fs.existsSync(ziel)).toBe(false);
    expect(lesePaketAngaben(bytesVon(pfade.steckbrief).toString('utf8'))).toEqual({
      id: antwort.kennung,
      revision: 1,
    });
    await neuGelesen();
    expect(await ruf('database:paketWahl')).toMatchObject({
      kennung: antwort.kennung,
      naechsterStand: 2,
    });
  });

  it('schreibt kein Paket, wenn Kennung und Stand nicht in den Steckbrief gehen', async () => {
    for (const [ergebnis, code] of [
      [{ ok: false, reason: 'conflict' }, 'standGeaendert'],
      // Die kurze Schreib-Sperre des Bausteins ist belegt: nichts geschrieben.
      [{ ok: false, reason: 'busy' }, 'kennungNichtSchreibbar'],
      [{ ok: false, reason: 'io', code: 'EACCES' }, 'kennungNichtSchreibbar'],
      [undefined, 'kennungNichtSchreibbar'],
    ]) {
      const { wurzel, pfade } = bibliothek();
      const ersetzen = vi.fn(async () => ergebnis);
      const { ruf, ziel } = await aufbau({ wurzel, ersetzen });
      const antwort = await gibAus(ruf);
      expect(antwort.ok).toBe(false);
      expect(antwort.code).toBe(code);
      // Der Schreibweg bekam den gelesenen Text als erwarteten Stand.
      expect(ersetzen).toHaveBeenCalledTimes(1);
      expect(ersetzen.mock.calls[0][0]).toBe(pfade.steckbrief);
      expect(ersetzen.mock.calls[0][2]).toEqual({ erwartet: STECKBRIEF });
      expect(fs.existsSync(ziel)).toBe(false);
      expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(STECKBRIEF);
    }
  });

  // W22 der Tafel der Schreibwege (Konzept «Schreib-Reihenfolge je Datei»,
  // Kapitel 4): Ein Schreiben zwischen dem frischen Lesen und dem Ersetzen geht
  // nicht verloren, der Baustein vergleicht im Platz der Reihe.
  it('lässt ein fremdes Schreiben zwischen Lesen und Ersetzen stehen', async () => {
    const { wurzel, pfade } = bibliothek();
    const fremd = `${STECKBRIEF}\nVon einem anderen Schreiber ergänzt.\n`;
    // Dieselbe Instanz des Bausteins, die das Programm bezieht: Der Platz der
    // Reihe hängt an der Modul-Instanz.
    const { ersetzeVerglichen } = createRequire(import.meta.url)(
      '../../src/main/documents/schreib-reihe.js',
    );
    const ersetzen = vi.fn(async (pfad, text, optionen) => {
      fs.writeFileSync(pfad, fremd);
      return ersetzeVerglichen(pfad, text, optionen);
    });
    const { ruf, ziel } = await aufbau({ wurzel, ersetzen });
    const antwort = await gibAus(ruf);
    expect(antwort).toMatchObject({ ok: false, code: 'standGeaendert' });
    expect(fs.existsSync(ziel)).toBe(false);
    expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(fremd);
  });

  it('weist einen Steckbrief ab, dessen Behälter keine Angaben aufnehmen kann', async () => {
    const { wurzel, pfade } = bibliothek();
    // Der Behälter in einer Zeile: Kennung und Stand gingen nur durch Umformatieren hinein.
    const einzeilig = '---\ndb-database: { name: Library }\n---\n\n# Library Database\n';
    fs.writeFileSync(pfade.steckbrief, einzeilig);
    const { ruf, ziel } = await aufbau({ wurzel });
    const antwort = await gibAus(ruf, { weitere: [] });
    expect(antwort).toMatchObject({ ok: false, code: 'kennungNichtSchreibbar' });
    expect(fs.existsSync(ziel)).toBe(false);
    expect(bytesVon(pfade.steckbrief).toString('utf8')).toBe(einzeilig);
  });
});

// --- Brücke ---------------------------------------------------------------------

describe('Paket ausgeben: die Brücke (4T-002769)', () => {
  it('bindet beide Aufrufe an ihre Kanäle und reicht die Parameter unverändert', async () => {
    const invoke = vi.fn(async (name) => ({ name }));
    const bruecke = datenbankBruecke({ invoke, on: vi.fn() });
    expect(await bruecke.databasePaketWahl()).toEqual({ name: 'database:paketWahl' });
    expect(invoke).toHaveBeenLastCalledWith('database:paketWahl');
    const params = { tabellenMitDaten: [] };
    expect(await bruecke.databaseExportPaket(params)).toEqual({ name: 'database:exportPaket' });
    expect(invoke.mock.calls[1][1]).toBe(params);
  });

  it('registriert genau die zwei Kanäle', async () => {
    const { wurzel } = bibliothek();
    const { kanaele } = await aufbau({ wurzel });
    expect([...kanaele.keys()].sort()).toEqual(['database:exportPaket', 'database:paketWahl']);
  });
});
