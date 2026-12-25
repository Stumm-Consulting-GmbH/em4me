// Befund-Eingang vom 2026-11-14 (Quelle 3E-000268): Ein Feld-Name mit einem
// Zeichen, das im Dateikopf Bedeutung hat, kommt ungeschützt in den Dateikopf
// einer Karteikarte. Je nach Name ist danach der ganze Dateikopf unlesbar, und
// der Datensatz fehlt der Tabelle, oder der geschriebene Wert liest sich leer.
//
// Echte Schreib-Schnittstelle am echten Dateisystem, Aufbau wie in
// `db-kartei-schreibweg.test.js`.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { werteDes, schreibFehler } from '../../src/main/database/record-auftrag-plan.js';
import { pruefeKonsistenz } from '../../src/main/database/konsistenz-pruefung.js';
import {
  schreibeKarteikarte,
  KARTEIKARTE_SCHREIBEN_CODES,
} from '../../src/shared/database/karteikarte-schreiben.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';

let wurzeln = [];
let verwaltungen = [];

afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  for (const dir of wurzeln) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows hält die Datei manchmal noch; der Temp-Rest ist unkritisch.
    }
  }
  wurzeln = [];
});

// Eine Kartei-Tabelle «Artikel» mit dem Schlüssel `name` und einem zweiten Feld.
function kartei(feld) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-karte-feldname-'));
  wurzeln.push(wurzel);
  const ordner = path.join(wurzel, 'Artikel');
  fs.mkdirSync(ordner);
  const tabelle = path.join(ordner, 'Artikel.md');
  const zeilen = ['---', 'db-table:', '  storage: cards', '  fields:', '    - name: name'];
  zeilen.push(`    - name: ${JSON.stringify(feld)}`, '  key: name', '  lastId: 1', '---', '');
  fs.writeFileSync(tabelle, zeilen.join('\n'), 'utf8');
  const tisch = path.join(ordner, 'Tisch.md');
  fs.writeFileSync(tisch, '---\ndb-record: r-00001\nname: Tisch\n---\n\nFreier Text.\n', 'utf8');
  return { wurzel, tabelle, tisch, stuhl: path.join(ordner, 'Stuhl.md') };
}

function schnittstelle() {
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
    erweiterungAktiv: () => true,
    jetzt: () => '2026-12-16T08:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
    warteAbstaende: [],
  });
}

const auftrag = (k, anweisung) =>
  schnittstelle().fuehreAuftragAus(k.wurzel, {
    anweisungen: [{ tabelle: 'Artikel/Artikel.md', ...anweisung }],
  });
// Die Anweisung von «Neue Karteikarte» (`karteikarte-anlegen.js`).
const neu = (k, name) =>
  auftrag(k, { art: 'create', karteikarte: { name }, pflichtAussetzen: true });
const aendern = (k, feld, wert) =>
  auftrag(k, {
    art: 'update',
    id: 'r-00001',
    werte: { [feld]: wert },
    erwartet: { name: 'Tisch', [feld]: '' },
  });

// Die Datensätze der Tabelle, frisch gelesen: Kennung und Werte.
async function datensaetze(k) {
  const bestand = await leseTabellenBestand(fs.promises, k.tabelle, 'Artikel/Artikel.md');
  return bestand.dateien
    .flatMap((d) => [...d.records.entries()])
    .map(([id, satz]) => [id, ...werteDes(satz)]);
}

// Namen, an denen der Dateikopf unlesbar wird.
const UNLESBAR = ['Preis: netto', 'Nr #1', '*Pflicht', '@Mail', '% Anteil', '[cm] Höhe'];
// Namen, unter denen der Wert beim Lesen fehlt.
const STILL_LEER = ['#Nr', '[cm]', '1.0', '007'];

describe('Gegenprobe: unauffällige Feld-Namen', () => {
  it.each(['Ort', 'Größe (cm)', 'a:b', 'Preis, netto'])(
    '«%s»: Anlegen und Ändern lesen sich wie geschrieben',
    async (feld) => {
      const k = kartei(feld);
      expect((await neu(k, 'Stuhl')).ok).toBe(true);
      expect((await aendern(k, feld, 'Wert')).ok).toBe(true);
      expect(await datensaetze(k)).toEqual([
        ['r-00002', 'Stuhl', ''],
        ['r-00001', 'Tisch', 'Wert'],
      ]);
    },
  );

  it('ein von Hand in Anführungszeichen geschriebener Feld-Name übersteht das Ändern', async () => {
    const k = kartei('Preis: netto');
    const text = fs
      .readFileSync(k.tisch, 'utf8')
      .replace('name: Tisch\n', 'name: Tisch\n"Preis: netto":\n');
    fs.writeFileSync(k.tisch, text, 'utf8');
    expect((await aendern(k, 'Preis: netto', '12')).ok).toBe(true);
    expect(await datensaetze(k)).toEqual([['r-00001', 'Tisch', '12']]);
  });
});

describe('Feld-Name mit Sonderzeichen im Dateikopf einer Karteikarte', () => {
  it.each([...UNLESBAR])(
    '«%s»: Die neue Karteikarte ist ein Datensatz der Tabelle',
    async (feld) => {
      const k = kartei(feld);
      expect((await neu(k, 'Stuhl')).ok).toBe(true);
      expect((await datensaetze(k)).map((d) => d[1])).toEqual(['Stuhl', 'Tisch']);
    },
  );

  it.each([...UNLESBAR, ...STILL_LEER])(
    '«%s»: Das Ändern einer vorhandenen Karteikarte liest sich wie geschrieben',
    async (feld) => {
      const k = kartei(feld);
      expect((await aendern(k, feld, 'Wert')).ok).toBe(true);
      expect(await datensaetze(k)).toEqual([['r-00001', 'Tisch', 'Wert']]);
    },
  );

  // Eine Karteikarte, die eine frühere Version oder eine Hand unlesbar
  // geschrieben hat: Sie fehlt in der Tabelle, und die Prüfung nennt sie mit
  // Datei und Grund (AK4); verloren geht nichts.
  it('eine unlesbar gewordene Karteikarte nennt die Konsistenz-Prüfung mit Datei und Grund', async () => {
    const k = kartei('Preis: netto');
    const unlesbar = '---\ndb-record: r-00001\nname: Tisch\nPreis: netto: 5\n---\n\nFreier Text.\n';
    fs.writeFileSync(k.tisch, unlesbar, 'utf8');
    expect(await datensaetze(k)).toEqual([]);
    const sicht = {
      dbKindsPerFile: new Map([[k.tabelle, ['table']]]),
      files: new Map([k.tabelle, k.tisch].map((p) => [p, []])),
    };
    const { befunde } = await pruefeKonsistenz({ fsp: fs.promises, wurzel: k.wurzel, sicht });
    // Genau dieser eine Befund: keine Meldung, die zum Entfernen rät.
    expect(befunde.map((b) => b.code)).toEqual(['konsistenzKarteikarteUnlesbar']);
    const gefunden = befunde;
    expect(gefunden[0].datei).toBe(k.tisch);
    expect(gefunden[0].wert).toBe('Tisch');
    expect(typeof gefunden[0].grund).toBe('string');
    expect(gefunden[0].grund).not.toBe('');
    expect(gefunden[0].grund).not.toContain('\n');
    expect(fs.readFileSync(k.tisch, 'utf8')).toBe(unlesbar);
  });

  // Wer eine unlesbar gewordene Karteikarte ändern will, erfährt, welches
  // Dokument es vermutlich ist, statt von einer fehlenden Datei zu lesen (AK3).
  it('das Ändern einer unlesbar gewordenen Karteikarte nennt das Dokument und schreibt nichts', async () => {
    const k = kartei('Preis: netto');
    const unlesbar = '---\ndb-record: r-00001\nname: Tisch\nPreis: netto: 5\n---\n\nFreier Text.\n';
    fs.writeFileSync(k.tisch, unlesbar, 'utf8');
    const ergebnis = await aendern(k, 'Preis: netto', '12');
    expect(ergebnis.ok).toBe(false);
    const codes = (ergebnis.lagen || [ergebnis]).map((l) => l.code);
    expect(codes).toContain('auftragKarteikarteUnlesbar');
    const lage = (ergebnis.lagen || [ergebnis]).find(
      (l) => l.code === 'auftragKarteikarteUnlesbar',
    );
    expect(lage.dokumente).toEqual(['Tisch']);
    expect(fs.readFileSync(k.tisch, 'utf8')).toBe(unlesbar);
  });

  // Eine Teil-Datei ist keine Karteikarte: Auch unlesbar nennt sie weder die
  // Konsistenz-Prüfung noch die Lage beim Ändern (Zweitblick, Befunde 5 und 6).
  const TEIL = 'Tisch\u2022part-00002.md';
  it('eine unlesbare Teil-Datei nennt die Konsistenz-Prüfung nicht', async () => {
    const k = kartei('Preis: netto');
    const teil = path.join(path.dirname(k.tisch), TEIL);
    fs.writeFileSync(teil, '---\nname: Tisch\nPreis: netto: 5\n---\n\nText.\n', 'utf8');
    const sicht = {
      dbKindsPerFile: new Map([[k.tabelle, ['table']]]),
      files: new Map([k.tabelle, k.tisch, teil].map((p) => [p, []])),
    };
    const { befunde } = await pruefeKonsistenz({ fsp: fs.promises, wurzel: k.wurzel, sicht });
    expect(befunde.filter((b) => b.code === 'konsistenzKarteikarteUnlesbar')).toEqual([]);
  });

  it('eine unlesbare Vorlage nennt die Konsistenz-Prüfung nicht', async () => {
    const k = kartei('Preis: netto');
    // Nur der Ordner der Tabelle zählt; ihn selbst zum Vorlagen-Ordner zu machen,
    // trifft die Vorlage; verglichen wird allein der Befund der unlesbaren Karte.
    const vorlagenOrdner = path.dirname(k.tisch);
    const vorlage = path.join(vorlagenOrdner, 'Leer.md');
    fs.writeFileSync(vorlage, '---\nname: Leer\nPreis: netto: 5\n---\n\nText.\n', 'utf8');
    const sicht = {
      dbKindsPerFile: new Map([[k.tabelle, ['table']]]),
      files: new Map([k.tabelle, k.tisch, vorlage].map((p) => [p, []])),
    };
    const lauf = (ordner) =>
      pruefeKonsistenz({ fsp: fs.promises, wurzel: k.wurzel, sicht, vorlagenOrdner: ordner });
    // Gegenprobe: Ohne Vorlagen-Ordner ist dieselbe Datei eine unlesbare Karteikarte.
    const ohne = (await lauf(null)).befunde.map((b) => b.code);
    expect(ohne).toContain('konsistenzKarteikarteUnlesbar');
    const mit = (await lauf(vorlagenOrdner)).befunde.map((b) => b.code);
    expect(mit).not.toContain('konsistenzKarteikarteUnlesbar');
  });

  it('das Ändern nennt eine unlesbare Teil-Datei nicht als vermutliche Karteikarte', async () => {
    const k = kartei('Preis: netto');
    const unlesbar = '---\ndb-record: r-00001\nname: Tisch\nPreis: netto: 5\n---\n\nFreier Text.\n';
    fs.writeFileSync(k.tisch, unlesbar, 'utf8');
    const teil = path.join(path.dirname(k.tisch), TEIL);
    fs.writeFileSync(teil, '---\nname: Tisch\nPreis: netto: 5\n---\n\nText.\n', 'utf8');
    const ergebnis = await aendern(k, 'Preis: netto', '12');
    expect(ergebnis.ok).toBe(false);
    const lage = (ergebnis.lagen || [ergebnis]).find(
      (l) => l.code === 'auftragKarteikarteUnlesbar',
    );
    expect(lage.dokumente).toEqual(['Tisch']);
  });

  // Ein Dokument ganz ohne Dateikopf ist nicht unlesbar, sondern ohne Kennung.
  it('ein Dokument ohne Dateikopf gilt nicht als unlesbar', async () => {
    const k = kartei('Preis: netto');
    fs.writeFileSync(k.tisch, 'Nur Text.\n', 'utf8');
    const sicht = {
      dbKindsPerFile: new Map([[k.tabelle, ['table']]]),
      files: new Map([k.tabelle, k.tisch].map((p) => [p, []])),
    };
    const { befunde } = await pruefeKonsistenz({ fsp: fs.promises, wurzel: k.wurzel, sicht });
    expect(befunde.filter((b) => b.code === 'konsistenzKarteikarteUnlesbar')).toEqual([]);
  });
});

// Auflage 3: Ein Schreibvorgang, dessen Ergebnis nicht wieder lesbar wäre,
// meldet keinen Erfolg. Am Schreibweg selbst geprüft, weil die Schreibweisen
// seit 4T-003237 keinen solchen Text mehr bilden; die Kennung kommt hier
// ungeprüft in den Dateikopf.
describe('Zurücklesen vor dem Schreiben', () => {
  it('ein Text, der sich nicht wieder lesen ließe, wird abgewiesen', () => {
    const datei = { text: '---\nname: Tisch\n---\n' };
    const felder = [{ name: 'name' }];
    const gebaut = schreibeKarteikarte(datei, felder, [
      { art: 'create', id: 'a: b: c', zellen: ['Tisch'] },
    ]);
    expect(gebaut).toEqual({ ok: false, code: KARTEIKARTE_SCHREIBEN_CODES.ergebnisUnlesbar });
  });

  it('ein Ändern, das den Text nicht ändert, gilt als Erfolg', () => {
    const datei = { text: '---\ndb-record: r-00001\nname: Tisch\n---\n' };
    const gebaut = schreibeKarteikarte(
      datei,
      [{ name: 'name' }],
      [{ art: 'update', id: 'r-00001', zellen: ['Tisch'] }],
    );
    expect(gebaut.ok).toBe(true);
  });

  // Ein lesbarer Dateikopf, der die Kennung nicht so trägt, wie sie geschrieben
  // wurde («007» liest sich als Zahl 7), führte die Karteikarte unter falscher
  // Kennung; auch das ist kein Erfolg.
  it('ein Kopf, der die Kennung anders zurückgibt, wird abgewiesen', () => {
    const gebaut = schreibeKarteikarte(
      { text: '---\nname: Tisch\n---\n' },
      [{ name: 'name' }],
      [{ art: 'create', id: '007', zellen: ['Tisch'] }],
    );
    expect(gebaut).toEqual({ ok: false, code: KARTEIKARTE_SCHREIBEN_CODES.ergebnisUnlesbar });
  });

  it('ein Ändern, das die Kennung unberührt lässt, gilt als Erfolg', () => {
    const datei = { text: '---\ndb-record: r-00001\nname: Tisch\n---\n' };
    const gebaut = schreibeKarteikarte(
      datei,
      [{ name: 'name' }],
      [{ art: 'update', id: 'r-00001', zellen: ['Stuhl'] }],
    );
    expect(gebaut.ok).toBe(true);
    expect(gebaut.text).toContain('Stuhl');
  });
});

// Der Auftrag übersetzt den abgewiesenen Text in die Lage, die die Karteikarte
// mit ihrem Namen nennt. Geprüft ist hier die Übersetzung; dass der Plan damit
// vor jedem Schreiben zurückkehrt, steht am Quelltext von `baueSchreibPlan`.
describe('Lage zu einem abgewiesenen Text', () => {
  const unlesbar = { ok: false, code: KARTEIKARTE_SCHREIBEN_CODES.ergebnisUnlesbar };

  it.each([
    ['C:\\Bereich\\Daten\\a.b.md', 'a.b'],
    ['/bereich/daten/Tisch.md', 'Tisch'],
    ['/bereich/daten/.md', '.md'],
  ])('%s heißt in der Lage «%s»', (pfad, name) => {
    const fehler = schreibFehler(unlesbar, 'Möbel', pfad);
    expect(fehler.ok).toBe(false);
    expect(fehler.lagen).toHaveLength(1);
    expect(fehler.lagen[0]).toMatchObject({
      code: 'auftragKarteikarteNichtLesbar',
      tabelle: 'Möbel',
      datei: pfad,
      name,
    });
  });

  it('ein anderer Abweis-Grund bleibt «Schreiben fehlgeschlagen»', () => {
    const fehler = schreibFehler({ ok: false, code: 'xyz' }, 'Möbel', '/d/Tisch.md');
    expect(fehler.lagen[0]).toMatchObject({ code: 'auftragSchreibenFehlgeschlagen', grund: 'xyz' });
  });
});

// Hier-bleibt-Punkt 5: von Hand geschriebene Schlüssel in Anführung, mit
// maskierten Zeichen und in einfachen Anführungszeichen, mit LF und CRLF.
describe('Von Hand geschriebene Schlüssel in Anführung', () => {
  const FAELLE = [
    ['"a\\x62"', 'ab'],
    ['"a\\tb"', 'a\tb'],
    ["'it''s'", "it's"],
  ];
  for (const zeilenende of ['\n', '\r\n']) {
    const art = zeilenende === '\n' ? 'LF' : 'CRLF';
    it.each(FAELLE)(`%s (${art}): Das Ändern trifft die vorhandene Angabe`, async (roh, feld) => {
      const k = kartei(feld);
      const text = [
        '---',
        'db-record: r-00001',
        'name: Tisch',
        `${roh}: alt`,
        '---',
        '',
        'Freier Text.',
        '',
      ].join(zeilenende);
      fs.writeFileSync(k.tisch, text, 'utf8');
      const ergebnis = await auftrag(k, {
        art: 'update',
        id: 'r-00001',
        werte: { [feld]: 'neu' },
        erwartet: { name: 'Tisch', [feld]: 'alt' },
      });
      expect(ergebnis.ok).toBe(true);
      expect(await datensaetze(k)).toEqual([['r-00001', 'Tisch', 'neu']]);
      const danach = fs.readFileSync(k.tisch, 'utf8');
      expect(danach.split(roh).length - 1).toBe(1);
      expect(danach.endsWith(`${zeilenende}Freier Text.${zeilenende}`)).toBe(true);
      if (zeilenende === '\r\n') expect(danach.replace(/\r\n/g, '')).not.toContain('\n');
    });
  }
});
