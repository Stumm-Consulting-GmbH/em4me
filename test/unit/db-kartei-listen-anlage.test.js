// 4T-002530: Die Seite des Haupt-Prozesses zu «Neue Zeile» einer Listen-Maske
// über einer Kartei-Tabelle. Die Zeile sendet beim Speichern ein Anlegen mit
// `karteikarte: { name }`, der Name ist der Wert des Schlüssel-Feldes.
//
// Geprüft wird an der echten Schreib-Schnittstelle auf einem echten Ordner,
// dass die Prüfung des Namens hier liegt und nicht in der Oberfläche: Das
// Eröffnen nennt das Schlüssel-Feld und schreibt nichts; ein vergebener, ein
// ungültiger und ein leerer Name legen nichts an und überschreiben nichts,
// auch kein Dokument, das keine Karteikarte ist, und nichts außerhalb des
// Ordners der Tabelle. Den Weg durch Gitter und Zeile prüft
// `renderer/db-listen-neue-zeile-kartei.test.js`.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';

let wurzel;
let sperrVerwaltung;
let s;

const TABELLE = 'Autoren/Autoren.md';
const NOTIZ = ['# Notiz', '', 'Freier Text ohne Dateikopf.', ''].join('\n');

function legeTabelle(schluessel) {
  const ordner = path.join(wurzel, 'Autoren');
  fs.mkdirSync(ordner);
  const kopf = [
    '---',
    'db-table:',
    '  storage: cards',
    '  fields:',
    '    - name: name',
    '    - name: ort',
    ...schluessel,
    '  lastId: 1',
    '---',
    '',
  ];
  fs.writeFileSync(path.join(ordner, 'Autoren.md'), kopf.join('\n'), 'utf8');
  fs.writeFileSync(
    path.join(ordner, 'Ada.md'),
    ['---', 'db-record: r-00001', 'name: Ada', 'ort: London', '---', ''].join('\n'),
    'utf8',
  );
  // Ein gewöhnliches Dokument im Ordner, das keine Karteikarte ist.
  fs.writeFileSync(path.join(ordner, 'Notiz.md'), NOTIZ, 'utf8');
}

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-kartei-liste-'));
  const leseKonfig = async () => undefined;
  sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig });
  s = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      leseKonfig,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
    }),
    erweiterungAktiv: () => true,
    jetzt: () => '2026-12-19T08:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
  });
});

afterEach(async () => {
  await sperrVerwaltung.gibAllesFrei();
  fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

// Alle sichtbaren Dateien des Bereichs mit Inhalt; Sperr- und Beleg-Ordner
// mit führendem Punkt gehören nicht zum Bild.
function bild(ordner = wurzel, vor = '') {
  const aus = {};
  for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const pfad = path.join(ordner, e.name);
    if (e.isDirectory()) Object.assign(aus, bild(pfad, `${vor}${e.name}/`));
    else aus[`${vor}${e.name}`] = fs.readFileSync(pfad, 'utf8');
  }
  return aus;
}

const lege = (name, werte = { name, ort: 'Paris' }) =>
  s.fuehreAuftragAus(wurzel, {
    anweisungen: [{ tabelle: TABELLE, art: 'create', karteikarte: { name }, werte }],
  });

describe('Eröffnen einer Neuanlage in einer Kartei-Tabelle (4T-002530)', () => {
  it.each([
    ['einteiligem Schlüssel das Feld', ['  key: name'], 'name'],
    ['zweiteiligem Schlüssel kein Feld', ['  key: [name, ort]'], null],
    ['fehlendem Schlüssel kein Feld', [], null],
  ])('weist ab, nennt bei %s und schreibt nichts', async (_fall, schluessel, erwartet) => {
    legeTabelle(schluessel);
    const vorher = bild();
    const ergebnis = await s.eroeffneNeuanlage(wurzel, TABELLE);
    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe('auftragKarteiTabelle');
    expect(ergebnis.kennung).toBeUndefined();
    expect(ergebnis.lagen[0].schluessel).toBe(erwartet);
    expect(bild()).toEqual(vorher);
  });
});

describe('Anlegen einer Karteikarte aus der Zeile einer Liste (4T-002530)', () => {
  beforeEach(() => legeTabelle(['  key: name']));

  it('legt die Karteikarte unter dem Schlüssel als Dateinamen an und lässt alles Übrige unberührt', async () => {
    const vorher = bild();
    const ergebnis = await lege('Grace');
    expect(ergebnis.ok).toBe(true);
    const nachher = bild();
    // An Dokumenten kommt allein die neue Karteikarte hinzu (daneben ihre Beleg-Datei).
    const dokumente = (b) => Object.keys(b).filter((n) => n.endsWith('.md'));
    expect(dokumente(nachher).sort()).toEqual([...dokumente(vorher), 'Autoren/Grace.md'].sort());
    expect(nachher['Autoren/Grace.md']).toContain('db-record: r-00002');
    expect(nachher['Autoren/Grace.md']).toContain('name: Grace');
    expect(nachher['Autoren/Grace.md']).toContain('ort: Paris');
    expect(nachher['Autoren/Ada.md']).toBe(vorher['Autoren/Ada.md']);
    expect(nachher['Autoren/Notiz.md']).toBe(NOTIZ);
  });

  it.each([
    ['eine vorhandene Karteikarte', 'Ada'],
    ['ein Dokument, das keine Karteikarte ist', 'Notiz'],
    ['die Tabellen-Datei selbst', 'Autoren'],
  ])('überschreibt %s nicht: abgewiesen, nichts geschrieben', async (_fall, name) => {
    const vorher = bild();
    const ergebnis = await lege(name);
    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe('auftragKarteiDateiVorhanden');
    expect(ergebnis.lagen[0].name).toBe(name);
    expect(bild()).toEqual(vorher);
  });

  it.each([
    'a/b',
    'a\\b',
    '../Fremd',
    '..\\..\\Fremd',
    'Frage?',
    'A:B',
    ' Grace',
    'Grace ',
    'Grace.md',
  ])(
    'weist den Namen «%s» ab, der kein zulässiger Dateiname ist, und schreibt nirgends',
    async (name) => {
      const vorher = bild();
      const ergebnis = await lege(name);
      expect(ergebnis.ok).toBe(false);
      expect(ergebnis.code).toBe('auftragKarteiNameUngueltig');
      expect(bild()).toEqual(vorher);
      expect(fs.existsSync(path.join(wurzel, '..', 'Fremd.md'))).toBe(false);
    },
  );

  it.each([[''], ['   ']])('weist den leeren Namen «%s» ab und schreibt nichts', async (name) => {
    const vorher = bild();
    const ergebnis = await lege(name, { ort: 'Paris' });
    expect(ergebnis.ok).toBe(false);
    expect(bild()).toEqual(vorher);
  });

  it('weist ein Anlegen ohne Namen ab und schreibt nichts', async () => {
    const vorher = bild();
    const ergebnis = await s.fuehreAuftragAus(wurzel, {
      anweisungen: [{ tabelle: TABELLE, art: 'create', werte: { ort: 'Paris' } }],
    });
    expect(ergebnis.code).toBe('auftragKarteiNameFehlt');
    expect(bild()).toEqual(vorher);
  });

  it('weist zwei neue Karteikarten gleichen Namens in einem Auftrag ganz ab (Positions-Bereich)', async () => {
    const vorher = bild();
    const anweisung = { tabelle: TABELLE, art: 'create', karteikarte: { name: 'Grace' } };
    const ergebnis = await s.fuehreAuftragAus(wurzel, {
      anweisungen: [
        { ...anweisung, werte: { name: 'Grace', ort: 'Paris' } },
        { ...anweisung, werte: { name: 'Grace', ort: 'Rom' } },
      ],
    });
    expect(ergebnis.ok).toBe(false);
    expect(bild()).toEqual(vorher);
  });
});
