// 4T-002638 (Epic 3E-000268, Schritt 7; Story 4S-001209 AK8, AK9): Der Übertrag
// der Belege beim Wechsel der Ablage-Form aus der Kartei-Form.
//
// **Gegenstand** ist die zweite Form des Bausteins `baueBelegUebertragung`
// (ohne Lösch-Beleg, ohne Entsorgen) und der Einstieg `planeBelegUebertragung`,
// der für alle Karteikarten einer Tabelle die Einträge eines Schreib-Plans
// liefert. Geschrieben wird dort nichts; die Prüffälle fügen die Einträge so an,
// wie die Klammer es tut (ein Anfüge-Aufruf je Eintrag an die Beleg-Datei neben
// der Bezugs-Datei), und lesen danach die Beleg-Datei der Tabelle.
//
// **Echtes Dateisystem in temporären Ordnern**, wie die Prüfdateien des
// Beleg-Schreibwegs und des Kartei-Schreibwegs.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  UEBERTRAGUNG_CODES,
  baueBelegUebertragung,
  belegPfadFuer,
  leseBelegDatei,
  schreibeBeleg,
} from '../../src/main/database/change-log.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { planeBelegUebertragung } from '../../src/main/database/record-auftrag-kartei.js';
import { anfuegeText, baueBeleg, leseBelege } from '../../src/shared/database/change-record.js';
// 4T-002688: Klammer und Wiederanlauf für den Randfall am Ende der Datei.
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll, protokollName } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { ART_CHANGE_LOG } from '../../src/main/database/lock-store.js';
import { LAGEN } from '../../src/main/database/record-auftrag-pruefung.js';

const fsp = fs.promises;

let tmpDirs = [];

afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

// Feste Uhr und feste Herkunft, damit die Belege vergleichbar sind.
function naht(takte) {
  let i = 0;
  return {
    jetzt: () => takte[Math.min(i++, takte.length - 1)],
    herkunft: () => ({ benutzer: 'anna', rechner: 'SC-026' }),
  };
}

const anlegen = (id, ort, vorgang) => ({
  art: 'create',
  id,
  vorgang,
  felder: [{ name: 'Ort', neu: ort }],
});
const aendern = (id, alt, neu, vorgang) => ({
  art: 'update',
  id,
  vorgang,
  felder: [{ name: 'Ort', alt, neu }],
});

// Eine Kartei-Tabelle «Autoren» mit den Karteikarten «Ada» (zwei Belege) und
// «Bob» (ein Beleg); die Beleg-Datei der Tabelle trägt bereits den Beleg eines
// gelöschten Datensatzes.
async function kartei({ storage = 'cards' } = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ablage-form-'));
  tmpDirs.push(wurzel);
  const tab = path.join(wurzel, 'Autoren.md');
  fs.writeFileSync(
    tab,
    `---\ndb-table:\n  storage: ${storage}\n  fields:\n    - name: Ort\n  lastId: 3\n---\n`,
    'utf8',
  );
  const ada = path.join(wurzel, 'Ada.md');
  fs.writeFileSync(ada, '---\ndb-record: r-1\nOrt: Bern\n---\n\nFreier Text.\n', 'utf8');
  const bob = path.join(wurzel, 'Bob.md');
  fs.writeFileSync(bob, '---\ndb-record: r-2\nOrt: Rom\n---\n', 'utf8');
  const takte = naht([
    '2026-10-20T09:00:00Z',
    '2026-10-20T09:10:00Z',
    '2026-10-20T09:20:00Z',
    '2026-10-20T09:30:00Z',
  ]);
  await schreibeBeleg(tab, anlegen('r-00003', 'Oslo', '1'), takte);
  await schreibeBeleg(ada, anlegen('r-00001', 'Basel', '2'), takte);
  await schreibeBeleg(ada, aendern('r-00001', 'Basel', 'Bern', '3'), takte);
  await schreibeBeleg(bob, anlegen('r-00002', 'Rom', '4'), takte);
  return { wurzel, tab, ada, bob };
}

// Fügt die Einträge eines Plans an, wie die Klammer es tut.
async function fuegeAn(eintraege) {
  for (const eintrag of eintraege)
    await fsp.appendFile(belegPfadFuer(eintrag.bezugsPfad), eintrag.text, 'utf8');
}

async function plane(tab) {
  const bestand = await leseTabellenBestand(fsp, tab, 'Autoren');
  expect(bestand.ok).toBe(true);
  return planeBelegUebertragung(bestand, fsp);
}

async function belegeDerTabelle(tab) {
  const gelesen = await leseBelegDatei(tab);
  expect(gelesen.ok).toBe(true);
  return gelesen.belege.map((b) => `${b.id}/${b.vorgang}/${b.art}`);
}

describe('Übertrag der Belege aller Karteikarten (4T-002638, AK9)', () => {
  it('liefert je Karteikarte einen Eintrag des Schreib-Plans und schreibt selbst nichts', async () => {
    const { tab, ada, bob } = await kartei();
    const vorher = fs.readFileSync(belegPfadFuer(tab), 'utf8');
    const geplant = await plane(tab);
    expect(geplant).toMatchObject({ ok: true, karteikarten: 2, uebertragen: 3 });
    expect(fs.readFileSync(belegPfadFuer(tab), 'utf8')).toBe(vorher);
    expect(geplant.belege.map((e) => e.angaben)).toEqual([
      // 4T-002688: `erwartet` ist die Zahl der intakten Belege des Schlüssels
      // nach dem Anfügen.
      { vorgang: '3', id: 'r-00001', erwartet: 1 },
      { vorgang: '4', id: 'r-00002', erwartet: 1 },
    ]);
    for (const eintrag of geplant.belege) {
      expect(eintrag).toMatchObject({ tabellenPfad: tab, bezugsPfad: tab, tabelle: 'Autoren' });
      // Der Text ist eine Folge von Anfüge-Texten und trägt den Beleg, an dem der
      // Wiederanlauf den Eintrag als angefügt erkennt.
      const { belege } = leseBelege(eintrag.text);
      expect(belege.some((b) => b.vorgang === eintrag.angaben.vorgang)).toBe(true);
      expect(eintrag.text.startsWith('\n|- ')).toBe(true);
    }
    // Der Text der Karteikarte wird Zeichen für Zeichen übernommen.
    expect(geplant.belege[0].text).toBe(fs.readFileSync(belegPfadFuer(ada), 'utf8'));
    expect(geplant.belege[1].text).toBe(fs.readFileSync(belegPfadFuer(bob), 'utf8'));
  });

  it('überträgt in die Beleg-Datei der Tabelle und lässt Karteikarten und ihre Beleg-Dateien liegen', async () => {
    const { tab, ada, bob } = await kartei();
    const adaBelege = fs.readFileSync(belegPfadFuer(ada), 'utf8');
    await fuegeAn((await plane(tab)).belege);
    expect(await belegeDerTabelle(tab)).toEqual([
      'r-00003/1/create',
      'r-00001/2/create',
      'r-00001/3/update',
      'r-00002/4/create',
    ]);
    for (const pfad of [ada, bob, belegPfadFuer(ada), belegPfadFuer(bob)])
      expect(fs.existsSync(pfad)).toBe(true);
    expect(fs.readFileSync(belegPfadFuer(ada), 'utf8')).toBe(adaBelege);
  });

  it('legt beim zweiten Lauf keinen Beleg doppelt an', async () => {
    const { tab } = await kartei();
    await fuegeAn((await plane(tab)).belege);
    const nachErstem = fs.readFileSync(belegPfadFuer(tab), 'utf8');
    const zweiter = await plane(tab);
    expect(zweiter).toMatchObject({ ok: true, belege: [], karteikarten: 0, uebertragen: 0 });
    await fuegeAn(zweiter.belege);
    expect(fs.readFileSync(belegPfadFuer(tab), 'utf8')).toBe(nachErstem);
  });

  it('überträgt nach einem ersten Lauf nur die seither hinzugekommenen Belege', async () => {
    const { tab, ada } = await kartei();
    await fuegeAn((await plane(tab)).belege);
    await schreibeBeleg(
      ada,
      aendern('r-00001', 'Bern', 'Genf', '9'),
      naht(['2026-10-21T08:00:00Z']),
    );
    const zweiter = await plane(tab);
    expect(zweiter).toMatchObject({ karteikarten: 1, uebertragen: 1 });
    expect(zweiter.belege[0].angaben).toEqual({ vorgang: '9', id: 'r-00001', erwartet: 1 });
    await fuegeAn(zweiter.belege);
    expect((await belegeDerTabelle(tab)).filter((z) => z.startsWith('r-00001/'))).toEqual([
      'r-00001/2/create',
      'r-00001/3/update',
      'r-00001/9/update',
    ]);
  });

  it('überträgt in der Tabellen-Form nichts, weil es keine Karteikarten gibt', async () => {
    const { tab } = await kartei({ storage: 'table' });
    const geplant = await plane(tab);
    expect(geplant).toEqual({ ok: true, belege: [], karteikarten: 0, uebertragen: 0 });
  });

  it('meldet eine Beleg-Datei mit fremder Kennung, statt sie unter falscher Kennung zu tragen', async () => {
    const { tab, bob } = await kartei();
    await schreibeBeleg(bob, anlegen('r-00007', 'Paris', '5'), naht(['2026-10-21T08:00:00Z']));
    const geplant = await plane(tab);
    expect(geplant.ok).toBe(false);
    expect(geplant.lage).toMatchObject({
      tabelle: 'Autoren',
      grund: UEBERTRAGUNG_CODES.fremdeKennung,
    });
  });
});

describe('Zweite Form des Bausteins neben der Form mit Lösch-Beleg (4T-002638, Schritt 7)', () => {
  it('verlangt in der zweiten Form eine Kennung und gibt nichts zum Entsorgen zurück', async () => {
    const { tab, ada } = await kartei();
    const ohne = await baueBelegUebertragung({
      karteikartePfad: ada,
      tabellenPfad: tab,
      ohneLoeschen: true,
    });
    expect(ohne).toMatchObject({ ok: false, code: UEBERTRAGUNG_CODES.kennung });
    const mit = await baueBelegUebertragung({
      karteikartePfad: ada,
      tabellenPfad: tab,
      kennung: 'r-1',
      ohneLoeschen: true,
    });
    expect(mit).toMatchObject({ ok: true, anzahl: 2, uebergangen: 0 });
    expect(mit).not.toHaveProperty('zuEntsorgen');
  });

  it('lässt die Form mit Lösch-Beleg unverändert: Kette, Lösch-Beleg, Entsorgen', async () => {
    const { tab, ada } = await kartei();
    const loeschBeleg = anfuegeText(
      baueBeleg({
        art: 'delete',
        id: 'r-00001',
        vorgang: '6',
        felder: [{ name: 'Ort', alt: 'Bern' }],
        zeitpunkt: '2026-10-22T08:00:00Z',
        herkunft: { benutzer: 'anna', rechner: 'SC-026' },
      }),
    );
    const kette = fs.readFileSync(belegPfadFuer(ada), 'utf8');
    const gebaut = await baueBelegUebertragung({
      karteikartePfad: ada,
      tabellenPfad: tab,
      loeschBeleg,
    });
    expect(gebaut).toEqual({
      ok: true,
      pfad: belegPfadFuer(tab),
      text: `${kette}${loeschBeleg}`,
      anzahl: 2,
      zuEntsorgen: [ada, belegPfadFuer(ada)],
    });
    // Ohne Lösch-Beleg bleibt die erste Form bei ihrer Abweisung.
    const ohne = await baueBelegUebertragung({ karteikartePfad: ada, tabellenPfad: tab });
    expect(ohne).toMatchObject({ ok: false, code: UEBERTRAGUNG_CODES.loeschBeleg });
  });
});

// --- 4T-002688: Wiederanlauf eines nach der Marke gescheiterten Übertrags ---------------
//
// Der Randfall: Die Beleg-Datei der Tabelle trägt schon k Belege mit Vorgangs- und
// Datensatz-Kennung der Karteikarte, die Karteikarte trägt k+1. Der Übertrag
// übergeht die ersten k und fügt einen an. Scheitert der Auftrag nach der Marke,
// bevor dieser eine angefügt ist, muss der Wiederanlauf ihn anfügen und darf die
// k vorhandenen nicht für den angefügten halten. Die Angaben des Eintrags tragen
// dafür `erwartet`, die Zahl der intakten Belege ihres Schlüssels nach dem Anfügen.
//
// Ein Protokoll-Eintrag ohne `erwartet` verhält sich wie bisher; das belegt der
// Bestands-Fall «AK5 unterscheidet Fremd-Beleg und gewöhnlichen Beleg unter
// derselben Kennung» in `db-intent-recovery.test.js`.

const KONFIG = { leseKonfig: async () => undefined };
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };

describe('Wiederanlauf des Übertrags der Belege (4T-002688)', () => {
  let verwaltung = null;
  afterEach(async () => {
    if (verwaltung) await verwaltung.gibAllesFrei();
    verwaltung = null;
  });

  // Die Klammer mit eingeschobenem Fehlschlag nach der Marke (`fehlschlag`
  // ersetzt Nähte des Dateizugriffs) und der Wiederanlauf derselben Verwaltung.
  async function scheitertNachDerMarke(wurzel, belege, fehlschlag) {
    verwaltung = erzeugeSperrVerwaltung(KONFIG);
    const klammer = erzeugeAbsichtsProtokoll({
      sperrVerwaltung: verwaltung,
      ...KONFIG,
      fsp: { ...fsp, ...fehlschlag },
    });
    const ergebnis = await klammer.fuehreAuftragDurch({
      bereichsWurzel: wurzel,
      sperren: [{ art: ART_CHANGE_LOG, tabelle: 'Autoren.md' }],
      vorbereiten: async () => ({
        ok: true,
        vorgang: 11,
        zeitpunkt: '2026-10-23T09:00:00Z',
        herkunft: HERKUNFT,
        plan: { dateien: [], belege },
      }),
    });
    expect(ergebnis.code).toBe(LAGEN.teilweiseGeschrieben);
    return erzeugeWiederanlauf({
      sperrVerwaltung: verwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (v) => klammer.laeuft(v),
      herkunft: () => HERKUNFT,
    });
  }

  const anfuegenScheitert = {
    appendFile: async () => {
      throw Object.assign(new Error('Platte voll'), { code: 'ENOSPC' });
    },
  };

  it('Rest-Fall: zwei Belege desselben Schlüssels auf der Karteikarte, einer in der Tabelle', async () => {
    const { wurzel, tab, ada } = await kartei();
    await fuegeAn((await plane(tab)).belege);
    const takte = naht(['2026-10-23T08:00:00Z', '2026-10-23T08:10:00Z', '2026-10-23T08:20:00Z']);
    await schreibeBeleg(tab, aendern('r-00001', 'Bern', 'Genf', '7'), takte);
    await schreibeBeleg(ada, aendern('r-00001', 'Bern', 'Genf', '7'), takte);
    await schreibeBeleg(ada, aendern('r-00001', 'Genf', 'Bern', '7'), takte);
    const geplant = await plane(tab);
    expect(geplant.belege.map((e) => e.angaben)).toEqual([
      { vorgang: '7', id: 'r-00001', erwartet: 2 },
    ]);
    const wiederanlauf = await scheitertNachDerMarke(wurzel, geplant.belege, anfuegenScheitert);
    const aufgeraeumt = await wiederanlauf.raeumeAuf(wurzel);
    expect(aufgeraeumt.ergebnisse.map((e) => e.lage)).toEqual(['fertiggeschrieben']);
    const siebener = (await belegeDerTabelle(tab)).filter((z) => z === 'r-00001/7/update');
    expect(siebener).toHaveLength(2);
    expect(await plane(tab)).toMatchObject({ ok: true, belege: [], uebertragen: 0 });
  });

  it('zweiter Wiederanlauf nach geschehenem Anfügen bei liegendem Protokoll: nichts doppelt', async () => {
    const { wurzel, tab, ada } = await kartei();
    await fuegeAn((await plane(tab)).belege);
    const takte = naht(['2026-10-23T08:00:00Z', '2026-10-23T08:10:00Z', '2026-10-23T08:20:00Z']);
    await schreibeBeleg(tab, aendern('r-00001', 'Bern', 'Genf', '7'), takte);
    await schreibeBeleg(ada, aendern('r-00001', 'Bern', 'Genf', '7'), takte);
    await schreibeBeleg(ada, aendern('r-00001', 'Genf', 'Bern', '7'), takte);
    const geplant = await plane(tab);
    // Angefügt wird, das Löschen des Protokolls scheitert: Es bleibt liegen.
    const protokoll = protokollName(11);
    const wiederanlauf = await scheitertNachDerMarke(wurzel, geplant.belege, {
      unlink: async (p) => {
        if (path.basename(p) === protokoll)
          throw Object.assign(new Error('gesperrt'), { code: 'EBUSY' });
        return fsp.unlink(p);
      },
    });
    const nachKlammer = await belegeDerTabelle(tab);
    expect(nachKlammer.filter((z) => z === 'r-00001/7/update')).toHaveLength(2);
    const aufgeraeumt = await wiederanlauf.raeumeAuf(wurzel);
    expect(aufgeraeumt.ergebnisse[0]).toMatchObject({
      lage: 'fertiggeschrieben',
      belege: { angefuegt: 0, uebersprungen: 1 },
    });
    expect(await belegeDerTabelle(tab)).toEqual(nachKlammer);
  });

  it('k vorhandene Belege desselben Schlüssels, k+1 auf der Karteikarte: der neue wird angefügt', async () => {
    const { wurzel, tab, ada } = await kartei();
    const takte = naht(['2026-10-23T08:00:00Z', '2026-10-23T08:10:00Z', '2026-10-23T08:20:00Z']);
    // Vorgang 7 trägt zwei Belege der Karteikarte; einer steht schon in der Tabelle (k = 1).
    await schreibeBeleg(tab, aendern('r-00001', 'Bern', 'Genf', '7'), takte);
    await schreibeBeleg(ada, aendern('r-00001', 'Bern', 'Genf', '7'), takte);
    await schreibeBeleg(ada, aendern('r-00001', 'Genf', 'Bern', '7'), takte);
    const geplant = await plane(tab);
    const eintragAda = geplant.belege.find((e) => e.angaben.id === 'r-00001');
    expect(leseBelege(eintragAda.text).belege.map((b) => b.vorgang)).toEqual(['2', '3', '7']);
    const vorher = (await belegeDerTabelle(tab)).filter((z) => z.startsWith('r-00001/'));
    expect(vorher).toEqual(['r-00001/7/update']);

    // Die Klammer scheitert nach der Marke am ersten Anfügen.
    const wiederanlauf = await scheitertNachDerMarke(wurzel, geplant.belege, anfuegenScheitert);
    expect(await belegeDerTabelle(tab)).toEqual(['r-00003/1/create', 'r-00001/7/update']);

    // Der Wiederanlauf schreibt zu Ende.
    const aufgeraeumt = await wiederanlauf.raeumeAuf(wurzel);
    expect(aufgeraeumt.ergebnisse.map((e) => e.lage)).toEqual(['fertiggeschrieben']);
    const danach = await belegeDerTabelle(tab);
    // Die Kette der Karteikarte steht vollständig in der Tabelle, keiner doppelt.
    expect(danach.filter((z) => z.startsWith('r-00001/'))).toEqual([
      'r-00001/7/update',
      'r-00001/2/create',
      'r-00001/3/update',
      'r-00001/7/update',
    ]);
    expect(danach.filter((z) => z.startsWith('r-00002/'))).toEqual(['r-00002/4/create']);
    // Ein zweiter Übertrag findet nichts mehr anzufügen.
    expect(await plane(tab)).toMatchObject({ ok: true, belege: [], uebertragen: 0 });
  });
});
