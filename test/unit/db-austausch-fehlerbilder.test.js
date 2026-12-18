// 4T-002688 (Epic 3E-000268, Story 4S-001208, Teil B): Die Fehlerbilder beim
// Anwenden des Einlesens einer CSV-Datei.
//
// Drei Gruppen von Fehlschlägen des Auftrags, je mit eigener Antwort des Kanals
// `database:csvImportApply`:
//
//   (1) nach der Marke des Absichts-Protokolls gescheitert:
//       `csvSchreibenBegonnen`, ohne Plan; der Vorgang nimmt kein weiteres
//       Anwenden an, weil der Wiederanlauf den Auftrag vorwärts fertigstellt
//       und ein zweites Anwenden jede Zeile ohne mitgebrachte Kennung ein
//       zweites Mal anlegte;
//   (2) vor dem Schreiben gescheitert, nicht am Inhalt, auch an einem hängenden
//       FRÜHEREN Auftrag: `csvAuftragGescheitert` mit der Lage der
//       Schreib-Schnittstelle (etwa `lage: 'auftragHaengt'` samt `tabellen`);
//       nichts ist geschrieben, ein neuer Versuch ist möglich;
//   (3) am Inhalt abgewiesen: wie bisher `csvStandGeaendert` mit neuem Plan.
//
// **Gemessen wird an den Dateien des Bereichs**, an den echten Kanälen, an einer
// echten Schreib-Schnittstelle mit echter Sperr-Verwaltung und echtem
// Dateisystem in temporären Ordnern. Den Fehlschlag schieben die Einschub-Punkte
// der Klammer ein (`benenneUm`, `durchschreiben`, `nimmGeordnet`), wie in den
// Prüfdateien der Schreib-Schnittstelle. Die Helfer zum Aufbau sind aus
// `db-austausch-einlesen.test.js` kopiert und nicht importiert, damit die
// Prüfdatei für sich steht.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { berechtigungRegel } from '../../src/main/database/record-regel-berechtigung.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { pruefregelnRegel } from '../../src/main/database/record-regel-pruefregeln.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { ABSICHT_PRAEFIX, erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { belegPfadFuer } from '../../src/main/database/change-log.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { ART_SWEEP, legeSperreAn } from '../../src/main/database/lock-store.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';
import { leseBelege } from '../../src/shared/database/change-record.js';
import {
  benenneUmMitWiederholung,
  durchschreibeDatei,
} from '../../src/main/documents/atomic-write.js';

// --- Aufbau ------------------------------------------------------------------------------

let tmpDirs = [];
let verwaltungen = [];

// 4T-002874: Ein angehaltener Auftrag hielte seinen Platz in der Reihe je Datei
// und unter Windows den Griff der kurzen Schreib-Sperre; ein fremder oder
// abgestürzter Prozess hält weder das eine noch das andere. Der Nachbau leert
// deshalb die Reihe (Muster aus db-intent-recovery-nachschaerfung.test.js).
const reihe = createRequire(import.meta.url)('../../src/main/documents/schreib-reihe.js');

afterEach(async () => {
  reihe._ruecksetzenFuerPruefungen();
  reihe.setzeSperrFassung(reihe.STANDARD_SPERR_FASSUNG);
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

const ZEITPUNKT = '2026-11-14T08:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-026' };
const KONFIG = { leseKonfig: async () => undefined };

function lege(wurzel, relativ, text) {
  const pfad = path.join(wurzel, ...relativ.split('/'));
  fs.mkdirSync(path.dirname(pfad), { recursive: true });
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

// Eine Tabelle OHNE Schlüssel: Zwei gleiche Zeilen sind zwei Datensätze. Nur so
// wird eine Verdopplung sichtbar, statt an der Schlüssel-Regel abzuprallen.
const NOTIZEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Titel',
  '      required: true',
  '    - name: Menge',
  '      type: number',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Erste',
  '| 1',
  '```',
  '',
].join('\n');

// Dieselbe Tabelle mit dem Schlüssel `Titel`, für die Abweisung am Inhalt.
const NOTIZEN_MIT_SCHLUESSEL = NOTIZEN.replace('  lastId: 1', '  key: Titel\n  lastId: 1');

function bereich(text = NOTIZEN) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-fehler-'));
  tmpDirs.push(wurzel);
  const kopf = lege(wurzel, 'Notizen.md', text);
  return { wurzel, kopf };
}

function rechte() {
  const je = { create: true, update: true, delete: true, define: false };
  return async () => ({ status: 'ready', rolle: 'pruefer', rechte: { Notizen: je } });
}

// Die Schreib-Schnittstelle mit Einschub-Punkten der Klammer: `klammer` geht an
// das Absichts-Protokoll (`benenneUm`, `durchschreiben`), `nimm` ersetzt das
// Nehmen der Sperren der Klammer. Zurück kommen Schnittstelle und Wiederanlauf.
function schnittstelle(sicht, { klammer = {}, nimm = null } = {}) {
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const klammerVerwaltung = {
    nimmGeordnet: (wurzel, gegenstaende) =>
      nimm
        ? nimm(sperrVerwaltung, wurzel, gegenstaende)
        : sperrVerwaltung.nimmGeordnet(wurzel, gegenstaende),
    gibZurueck: (wurzel, genommen) => sperrVerwaltung.gibZurueck(wurzel, genommen),
  };
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({
    sperrVerwaltung: klammerVerwaltung,
    ...KONFIG,
    ...klammer,
  });
  const pruefNaht = erzeugePruefNaht({
    regeln: [berechtigungRegel, verweisRegel, schluesselRegel, pruefregelnRegel],
    tabellenSicht: sicht,
    rechteFuer: rechte(),
    fsp: fs.promises,
  });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
    herkunft: () => HERKUNFT,
  });
  const s = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht,
    rechteFuer: rechte(),
  });
  return { s, wiederanlauf };
}

// Die Kanäle an einer echten Schnittstelle, mit Attrappe des Öffnen-Dialogs.
// `aufrufe.auftraege` zählt die Aufträge an die Schreib-Schnittstelle.
function aufbau({ wurzel, kopf }, optionen = {}) {
  const sicht = () => ({
    status: 'ready',
    sicht: { dbKindsPerFile: new Map([[kopf, ['table']]]) },
  });
  const { s, wiederanlauf } = schnittstelle(sicht, optionen);
  const aufrufe = { auftraege: 0 };
  const vorAuftrag = optionen.vorAuftrag || (() => {});
  const gezaehlt = {
    ...s,
    fuehreAuftragAus: async (w, auftrag) => {
      aufrufe.auftraege += 1;
      vorAuftrag();
      return s.fuehreAuftragAus(w, auftrag);
    },
  };
  const kanaele = new Map();
  const zustand = { quelle: null };
  registerDatabaseCsvImportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [zustand.quelle] }),
    },
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => sicht(),
      // 4T-003066: `geoeffnet` ist ein unverändert geöffnetes Dokument; die
      // Schicht führt seinen Text, ungespeichert ist es nicht.
      bufferTextFor: (p) => (p === optionen.geoeffnet ? 'Stand' : null),
      hatUngespeichertenStand: () => false,
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => true,
    tForWindow: (_fenster, key) => `[${key}]`,
    schreibSchnittstelle: gezaehlt,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    leseDezimalzeichen: () => '.',
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params);
  const csv = optionen.csv || 'Titel;Menge\r\nZweite;2\r\nDritte;3\r\n';
  zustand.quelle = lege(wurzel, 'quelle/daten.csv', csv);
  return { ruf, aufrufe, wiederanlauf };
}

async function oeffneUndPlane(k) {
  const offen = await k.ruf('database:csvImportOpen', { tabelle: 'Notizen' });
  expect(offen.ok).toBe(true);
  const antwort = await k.ruf('database:csvImportPlan', {
    vorgang: offen.vorgang,
    trennzeichen: offen.trennzeichen,
    angaben: {},
  });
  expect(antwort.ok).toBe(true);
  expect(antwort.plan.angelegt).toBe(2);
  return { offen, plan: antwort.plan };
}

function anwenden(k, offen, plan) {
  return k.ruf('database:csvImportApply', {
    vorgang: offen.vorgang,
    trennzeichen: plan.trennzeichen,
    angaben: {},
    signatur: plan.signatur,
  });
}

// Die Titel aller Datensätze der Tabelle, in der Reihenfolge der Datei.
function titel(kopf) {
  const text = fs.readFileSync(kopf, 'utf8');
  return [...text.matchAll(/\|- id="r-\d+"\n\| ([^\n]*)\n/g)].map((m) => m[1]);
}

// --- (1) Nach der Marke gescheitert ------------------------------------------------------

describe('CSV einlesen: Schreiben begonnen (4T-002688, AK3)', () => {
  it('nach der Marke gescheitert: Vorgang gesperrt, kein zweiter Auftrag, nach dem Wiederanlauf jeder Datensatz genau einmal', async () => {
    const b = bereich();
    let umbenennungen = 0;
    const k = aufbau(b, {
      klammer: {
        // Das erste Umbenennen nach der Marke scheitert, jedes weitere gelingt.
        benenneUm: async (von, nach, opts) => {
          umbenennungen += 1;
          if (umbenennungen === 1) throw Object.assign(new Error('EIO'), { code: 'EIO' });
          return benenneUmMitWiederholung(von, nach, opts);
        },
      },
    });
    const { offen, plan } = await oeffneUndPlane(k);

    const erste = await anwenden(k, offen, plan);
    expect(erste).toEqual({ ok: false, code: 'csvSchreibenBegonnen' });
    expect(k.aufrufe.auftraege).toBe(1);

    // Ein zweites Anwenden und ein neuer Plan werden abgewiesen, ohne Auftrag.
    expect(await anwenden(k, offen, plan)).toEqual({ ok: false, code: 'csvSchreibenBegonnen' });
    const neuerPlan = await k.ruf('database:csvImportPlan', {
      vorgang: offen.vorgang,
      trennzeichen: plan.trennzeichen,
      angaben: {},
    });
    expect(neuerPlan).toEqual({ ok: false, code: 'csvSchreibenBegonnen' });
    expect(k.aufrufe.auftraege).toBe(1);

    // Der Wiederanlauf stellt den Auftrag vorwärts fertig.
    expect((await k.wiederanlauf.raeumeAuf(b.wurzel)).ok).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite', 'Dritte']);
  });
});

// --- (2) Vor dem Schreiben gescheitert ---------------------------------------------------

describe('CSV einlesen: vor dem Schreiben gescheitert (4T-002688, AK4)', () => {
  it('Sperre nicht erlangt: eigene Lage, nichts geschrieben, nach freier Sperre gelingt ein neuer Versuch', async () => {
    const b = bereich();
    let belegt = true;
    const k = aufbau(b, {
      // Solange `belegt` gilt, meldet das Nehmen eine belegte Sperre, wie bei
      // einem anderen Schreiber derselben Tabelle.
      nimm: (verwaltung, wurzel, gegenstaende) =>
        belegt
          ? { ok: true, gehalten: false, konflikt: null, gegenstand: gegenstaende[0] }
          : verwaltung.nimmGeordnet(wurzel, gegenstaende),
    });
    const vorher = fs.readFileSync(b.kopf, 'utf8');
    const { offen, plan } = await oeffneUndPlane(k);

    const antwort = await anwenden(k, offen, plan);
    expect(antwort).toEqual({
      ok: false,
      code: 'csvAuftragGescheitert',
      lage: 'auftragSperreNichtErlangt',
      tabelle: 'Notizen',
    });
    expect(fs.readFileSync(b.kopf, 'utf8')).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(b.kopf))).toBe(false);

    belegt = false;
    const zweite = await anwenden(k, offen, plan);
    expect(zweite.ok).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite', 'Dritte']);
  });

  it('Schreibfehler vor der Marke: eigene Lage, nichts geschrieben, ein neuer Versuch gelingt', async () => {
    const b = bereich();
    let durchgeschrieben = 0;
    const k = aufbau(b, {
      klammer: {
        // Das Durchschreiben der ersten Schattenkopie scheitert, vor der Marke.
        durchschreiben: async (pfad) => {
          durchgeschrieben += 1;
          if (durchgeschrieben === 1) throw Object.assign(new Error('EIO'), { code: 'EIO' });
          return durchschreibeDatei(pfad);
        },
      },
    });
    const vorher = fs.readFileSync(b.kopf, 'utf8');
    const { offen, plan } = await oeffneUndPlane(k);

    const antwort = await anwenden(k, offen, plan);
    expect(antwort.code).toBe('csvAuftragGescheitert');
    expect(antwort.lage).toBe('auftragSchreibenFehlgeschlagen');
    expect(antwort.plan).toBeUndefined();
    expect(fs.readFileSync(b.kopf, 'utf8')).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(b.kopf))).toBe(false);

    expect((await anwenden(k, offen, plan)).ok).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite', 'Dritte']);
  });
});

// --- Erfolgsfall: ein einziger Auftrag (Story 4S-000966, zweite Runde) --------------------
//
// Gezählt wird wie im Fall nach der Marke über `aufrufe.auftraege`. Die Tabelle
// steht in der Kartei-Form, damit die angenommenen Zeilen auf mehrere Dateien
// verteilt sind: je Zeile eine Karteikarte mit eigener Beleg-Datei.
describe('CSV einlesen: Erfolgsfall als ein Auftrag (Story 4S-000966)', () => {
  it('drei angenommene Zeilen in drei Karteikarten: genau ein Auftrag, alle Belege mit derselben Vorgangs-Kennung', async () => {
    const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-fehler-'));
    tmpDirs.push(wurzel);
    const kartei = NOTIZEN.replace('db-table:\n', 'db-table:\n  storage: cards\n  key: Titel\n')
      .replace(/```perspective-records[\s\S]*```\n/, '')
      .replace('lastId: 1', 'lastId: 0');
    const b = { wurzel, kopf: lege(wurzel, 'Notizen/Notizen.md', kartei) };
    const k = aufbau(b, { csv: 'Titel;Menge\r\nZweite;2\r\nDritte;3\r\nVierte;4\r\n' });
    const offen = await k.ruf('database:csvImportOpen', { tabelle: 'Notizen' });
    expect(offen.ok).toBe(true);
    const params = { vorgang: offen.vorgang, trennzeichen: offen.trennzeichen, angaben: {} };
    const { plan } = await k.ruf('database:csvImportPlan', params);
    expect([plan.angelegt, plan.abgewiesen]).toEqual([3, 0]);
    // Die Vorschau gibt keinen Auftrag.
    expect(k.aufrufe.auftraege).toBe(0);

    const antwort = await k.ruf('database:csvImportApply', { ...params, signatur: plan.signatur });
    expect(antwort.ok).toBe(true);
    expect(k.aufrufe.auftraege).toBe(1);
    const ordner = path.dirname(b.kopf);
    const vorgaenge = ['Zweite', 'Dritte', 'Vierte'].map((name) => {
      const { belege } = leseBelege(fs.readFileSync(path.join(ordner, `${name}.mddl`), 'utf8'));
      expect(belege.map((x) => x.art)).toEqual(['create']);
      return belege[0].vorgang;
    });
    expect(vorgaenge[0]).toMatch(/\S/);
    expect(new Set(vorgaenge).size).toBe(1);
  });
});

describe('CSV einlesen: hängender früherer Auftrag (4T-002688, AK4)', () => {
  it('ein liegengebliebenes Protokoll, das der Wiederanlauf nicht fertigstellt: eigene Lage mit den Tabellen, nichts geschrieben, Vorgang nicht gesperrt', async () => {
    const b = bereich();
    // Ein früheres Einlesen anderer Zeilen bleibt nach der Marke am ersten
    // Umbenennen stehen, wie ein Prozess, der dort angehalten ist. Ein solcher
    // Prozess hält weder einen Platz der Reihe dieses Prozesses noch den Griff
    // der kurzen Schreib-Sperre: leere Sperr-Fassung, Reihe am Haltepunkt geleert.
    reihe.setzeSperrFassung(null);
    let erreicht;
    const angehalten = new Promise((r) => (erreicht = r));
    const frueher = aufbau(b, {
      csv: 'Titel;Menge\r\nAlt;7\r\nAlter;8\r\n',
      klammer: {
        benenneUm: () => {
          reihe._ruecksetzenFuerPruefungen();
          erreicht();
          return new Promise(() => {});
        },
      },
    });
    const f = await oeffneUndPlane(frueher);
    void anwenden(frueher, f.offen, f.plan);
    await angehalten;
    // Den Wiederanlauf hält ein anderer Rechner auf, der gerade aufräumt.
    const ordner = path.join(b.wurzel, DEFAULT_LOCK_FOLDER_NAME);
    const name = fs.readdirSync(ordner).find((n) => n.startsWith(ABSICHT_PRAEFIX));
    const { vorgang } = JSON.parse(fs.readFileSync(path.join(ordner, name), 'utf8'));
    const fremd = await legeSperreAn(
      b.wurzel,
      { art: ART_SWEEP, id: vorgang },
      { marke: 'fremd', pid: 424242 },
      {
        ...KONFIG,
        herkunft: () => ({ benutzer: 'bert', rechner: 'FREMD-PC' }),
        jetzt: () => `${new Date().toISOString().slice(0, 19)}Z`,
      },
    );
    const vorher = fs.readFileSync(b.kopf, 'utf8');

    const k = aufbau(b);
    const { offen, plan } = await oeffneUndPlane(k);
    const antwort = await anwenden(k, offen, plan);
    expect(antwort).toEqual({
      ok: false,
      code: 'csvAuftragGescheitert',
      lage: 'auftragHaengt',
      tabelle: 'Notizen',
      tabellen: ['Notizen'],
    });
    expect(fs.readFileSync(b.kopf, 'utf8')).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(b.kopf))).toBe(false);

    // Nicht gesperrt: Ist das Hindernis fort, stellt der nächste Auftrag den
    // früheren fertig, und derselbe Vorgang liest seine Zeilen ein.
    fs.unlinkSync(fremd.pfad);
    expect((await anwenden(k, offen, plan)).ok).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Alt', 'Alter', 'Zweite', 'Dritte']);
  });
});

// --- (3) Am Inhalt abgewiesen ------------------------------------------------------------

describe('CSV einlesen: am Inhalt abgewiesen (4T-002688, Teil B, Punkt 3)', () => {
  it('ein zwischen Vorschau und Anwenden belegter Schlüssel: Stand geändert mit neuem Plan', async () => {
    const b = bereich(NOTIZEN_MIT_SCHLUESSEL);
    let eingriff = () => {};
    // Zwischen Prüf-Lauf und Auftrag belegt ein anderer Weg den Schlüssel
    // «Dritte»: Der Auftrag scheitert unter der Sperre an der Schlüssel-Regel.
    const k = aufbau(b, { vorAuftrag: () => eingriff() });
    const { offen, plan } = await oeffneUndPlane(k);
    eingriff = () =>
      fs.writeFileSync(
        b.kopf,
        NOTIZEN_MIT_SCHLUESSEL.replace('| 1\n```', '| 1\n|- id="r-00002"\n| Dritte\n| 9\n```'),
        'utf8',
      );
    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(false);
    expect(antwort.code).toBe('csvStandGeaendert');
    expect(antwort.plan.angelegt).toBe(1);
    expect(titel(b.kopf)).toEqual(['Erste', 'Dritte']);
  });
});

// --- Teil D: Wagenrücklauf in einer Zelle ------------------------------------------------

describe('Einlesen: ein Wagenrücklauf in einer Zelle verlässt den Datensatz-Block nicht (4T-002688, Teil D)', () => {
  it('Vorschau und Anwenden: kein Wagenrücklauf in der Datei, keine unmaskierte Zaun-Zeile im Block, Wert mit Zeilenvorschub zurück', async () => {
    const b = bereich();
    const wert = 'a\r```\nSiehe ![[Geheim]] und ![b](bild.png)';
    // Die Zelle in Anführungszeichen; der CSV-Leser übernimmt den einzelnen
    // Wagenrücklauf in den Wert.
    const k = aufbau(b, { csv: `Titel;Menge\r\n"${wert}";1\r\nZweite;2\r\n` });
    const { offen, plan } = await oeffneUndPlane(k);
    expect((await anwenden(k, offen, plan)).ok).toBe(true);

    const text = fs.readFileSync(b.kopf, 'utf8');
    expect(text).not.toContain('\r');
    // Zwischen Öffnung und Schluss des Zauns steht keine Zeile, die mit drei
    // Backticks beginnt: Die Zaun-Zeile im Wert trägt den Rückstrich.
    const zeilen = text.split('\n');
    const auf = zeilen.indexOf('```perspective-records');
    const zu = zeilen.indexOf('```', auf + 1);
    expect(auf).toBeGreaterThanOrEqual(0);
    expect(zu).toBeGreaterThan(auf);
    const innen = zeilen.slice(auf + 1, zu);
    expect(innen.filter((z) => z.startsWith('```'))).toEqual([]);
    expect(innen.some((z) => z.startsWith('\\```'))).toBe(true);
    // Hinter dem Schluss des Zauns steht nichts vom Wert.
    expect(zeilen.slice(zu + 1).join('\n')).not.toContain('Geheim');

    // Über den Leser der Anwendung zurück: der Wert mit Zeilenvorschub.
    const bestand = await leseTabellenBestand(fs.promises, b.kopf, 'Notizen');
    expect(bestand.ok).toBe(true);
    const datensatz = bestand.dateien[0].records.get('r-00002');
    expect(datensatz.cells[0].text).toBe('a\n```\nSiehe ![[Geheim]] und ![b](bild.png)');
  });
});

// --- 4T-003066: unberechtigte Sperre bei einer nur geöffneten Tabelle ----------------------

describe('CSV einlesen: eine nur geöffnete Tabelle sperrt nicht (4T-003066, Auflage der Abnahme 002)', () => {
  // Seit 4T-002812 meldet jedes geöffnete Dokument seinen Stand an die Schicht
  // der ungespeicherten Stände, auch unverändert. Das Einlesen fragt das
  // Merkmal «ungespeichert», nicht das bloße Vorliegen eines Stands.
  it('die Kopf-Datei ist geöffnet, aber unverändert: Öffnen, Vorschau und Anwenden gelingen', async () => {
    const b = bereich();
    const k = aufbau(b, { geoeffnet: b.kopf });
    const { offen, plan } = await oeffneUndPlane(k);
    expect((await anwenden(k, offen, plan)).ok).toBe(true);
  });
});

// 4T-003066 (Epic 3E-000269, Auflage der Abnahme 002): Wächter gegen das
// Fehlermuster. Seit 4T-002812 meldet jedes geöffnete Dokument seinen Stand;
// «die Schicht führt einen Text» oder «die Schicht führt einen Eintrag» heißt
// darum nicht «ungespeichert». Wer das fragt, nimmt hatUngespeichertenStand
// oder ungespeichertePfadeUnter. Der Wächter steht hier, weil alle vier
// betroffenen Prüfstellen zum Datenbank-Austausch gehören und diese Prüfdatei im
// Ausschnitt der Klasse Ä5 steht. Gelesen wird der Quelltext der Hauptseite,
// einmal im Modulkopf, damit das Zeitlimit der Prüffälle die Lesung nicht bemisst.
const SRC_MAIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/main');
const QUELLEN_MAIN = new Map();
(function sammle(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sammle(p);
    else if (e.name.endsWith('.js')) {
      QUELLEN_MAIN.set(
        path.relative(SRC_MAIN, p).split(path.sep).join('/'),
        fs.readFileSync(p, 'utf8'),
      );
    }
  }
})(SRC_MAIN);
// Der Eigenschaften-Speicherweg im Anzeige-Prozess, ebenfalls im Modulkopf gelesen.
const EIGENSCHAFTEN_SPEICHERN = fs.readFileSync(
  path.resolve(SRC_MAIN, '../renderer/modules/properties/properties-save.js'),
  'utf8',
);

describe('Puffer-Overlay: «ungespeichert» nur über das Merkmal (4T-003066)', () => {
  it('kein Vergleich des Puffer-Texts mit null als Prüfung auf ungespeichert', () => {
    expect(QUELLEN_MAIN.size).toBeGreaterThan(50);
    const muster = /bufferTextFor\([^()]*\)\s*[!=]==?\s*null/;
    const treffer = [...QUELLEN_MAIN].filter(([, text]) => muster.test(text)).map(([r]) => r);
    expect(treffer).toEqual([]);
  });

  it('die Einträge einer Wurzel nutzt außerhalb des Index nur die bekannte Stelle', () => {
    // area/area-stats.js zählt für den Stand-Hinweis der Bereichs-Statistik die
    // Einträge; dieselbe Frage, gemeldet an den zuständigen Bereich, bis zu ihrer
    // Behebung hier als bekannte Stelle geführt.
    const erlaubt = new Set(['backlinks.js', 'area/area-stats.js']);
    const treffer = [...QUELLEN_MAIN]
      .filter(([r]) => !r.startsWith('index/') && !erlaubt.has(r))
      .filter(([, text]) => /\boverlaysUnder\s*\(/.test(text))
      .map(([r]) => r);
    expect(treffer).toEqual([]);
  });
  // Sicherheits-Review Runde 3: Wird eine Eigenschaft geändert und der Reiter
  // innerhalb der Wartezeit gewechselt, schreibt der nachgeholte Speicherweg den
  // verlassenen Reiter, während der Editor schon den neuen zeigt. Ohne eigene
  // Meldung kennt der Hauptprozess dann nur den unveränderten Stand vom Öffnen,
  // und die Prüfstellen ließen einen Schreibweg über die ungespeicherte Änderung.
  it('der Speicherweg der Eigenschaften meldet den Stand auch beim Reiter-Wechsel', () => {
    const zweig = EIGENSCHAFTEN_SPEICHERN.match(/if \(!stillActive\) \{([\s\S]*?)\n {2}\}/);
    expect(zweig).not.toBeNull();
    expect(zweig[1]).toMatch(/\bscheduleIndexOverlay\(tab\);/);
  });
});
