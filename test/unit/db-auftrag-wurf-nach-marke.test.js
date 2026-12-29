// 4T-002853 (Epic 3E-000268, Story 4S-001208): Ein Wurf nach der Marke des
// Absichts-Protokolls wird nicht als «Sperre nicht erlangt» gemeldet.
//
// Die Schreib-Schnittstelle fing bis hierher jeden Wurf aus der Klammer und
// meldete ihn als `auftragSperreNichtErlangt`, auch wenn er erst nach der Marke
// entstand, also wenn der Auftrag schon geschrieben war oder vom Wiederanlauf
// zu Ende geschrieben wird. Ein Aufrufer, der darauf erneut anlegt, verdoppelte
// Datensätze. Geprüft wird die Grenze an der Marke:
//
//   AK1 ein Wurf nach der Marke: solange das Protokoll liegt «teilweise
//       geschrieben», nach dem Löschen des Protokolls und in der Verdichtung
//       ein gelungener Auftrag;
//   AK2 ein Wurf vor der Marke: weiter «Sperre nicht erlangt», nichts geschrieben;
//   AK3 das Einlesen einer CSV-Datei legt bei einem Wurf nach dem Schreiben
//       keinen Datensatz doppelt an, und der Wiederanlauf schreibt den Auftrag
//       zu Ende (Auflage 1 der Plan-Freigabe).
//
// 4T-003263 ergänzt die Grenze selbst: Wirft beim Setzen der Marke das Lesen
// eines Fehler-Grundes, obwohl das Protokoll schon liegt, gilt ebenfalls
// «teilweise geschrieben» und nicht «Sperre nicht erlangt».
//
// **Gemessen wird an den Dateien des Bereichs**, an einer echten
// Schreib-Schnittstelle mit echter Sperr-Verwaltung und echtem Dateisystem in
// temporären Ordnern. Den Wurf schieben die Nähte der Klammer ein
// (`benenneUm`, `gibZurueck`, `nimmGeordnet`) und, für die Verdichtung, die
// Beleg-Sperre der Verwaltung. Das Lösen einer Schattenkopie hat keine Naht und
// wirft praktisch nicht (Abmelden aus einer Menge im Speicher); für einen Wurf
// in den Schritten nach der Marke, solange das Protokoll liegt, steht deshalb
// ein Wurf, den kein benannter Fang der Schritte abfängt: ein Fehler, dessen
// Code sich nicht lesen lässt. Die Helfer zum Aufbau sind aus
// `db-austausch-fehlerbilder.test.js` kopiert und nicht importiert, damit die
// Prüfdatei für sich steht.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { berechtigungRegel } from '../../src/main/database/record-regel-berechtigung.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { pruefregelnRegel } from '../../src/main/database/record-regel-pruefregeln.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { ART_CHANGE_LOG } from '../../src/main/database/lock-store.js';
import { ABSICHT_PRAEFIX, erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { LAGEN } from '../../src/main/database/record-auftrag-pruefung.js';
import { belegPfadFuer } from '../../src/main/database/change-log.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';
import { benenneUmMitWiederholung } from '../../src/main/documents/atomic-write.js';

// --- Aufbau ------------------------------------------------------------------------------

let tmpDirs = [];
let verwaltungen = [];

afterEach(async () => {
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

const ZEITPUNKT = '2026-11-25T08:00:00Z';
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

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wurf-marke-'));
  tmpDirs.push(wurzel);
  const kopf = lege(wurzel, 'Notizen.md', NOTIZEN);
  return { wurzel, kopf };
}

function rechte() {
  const je = { create: true, update: true, delete: true, define: false };
  return async () => ({ status: 'ready', rolle: 'pruefer', rechte: { Notizen: je } });
}

function sichtFuer(kopf) {
  return () => ({ status: 'ready', sicht: { dbKindsPerFile: new Map([[kopf, ['table']]]) } });
}

/**
 * Die Schreib-Schnittstelle mit Einschub-Punkten.
 *
 * @param {Function} sicht Die Tabellen-Sicht.
 * @param {object} [nähte]
 * @param {object} [nähte.klammer] Geht an das Absichts-Protokoll (`benenneUm`).
 * @param {Function} [nähte.nimm] Ersetzt das Nehmen der Sperren der Klammer.
 * @param {Function} [nähte.gibZurueck] Ersetzt das Zurückgeben der Klammer.
 * @param {Function} [nähte.belegSperreFuer] Ersetzt die Beleg-Sperre der
 *   Verdichtung an der Schnittstelle.
 */
function schnittstelle(
  sicht,
  { klammer = {}, nimm = null, gibZurueck = null, belegSperreFuer = null } = {},
) {
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const klammerVerwaltung = {
    nimmGeordnet: (wurzel, gegenstaende) =>
      nimm
        ? nimm(sperrVerwaltung, wurzel, gegenstaende)
        : sperrVerwaltung.nimmGeordnet(wurzel, gegenstaende),
    gibZurueck: (wurzel, genommen) =>
      gibZurueck
        ? gibZurueck(sperrVerwaltung, wurzel, genommen)
        : sperrVerwaltung.gibZurueck(wurzel, genommen),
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
    sperrVerwaltung: belegSperreFuer ? { ...sperrVerwaltung, belegSperreFuer } : sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht,
    rechteFuer: rechte(),
  });
  return { s, wiederanlauf, sperrVerwaltung };
}

// Die Kanäle des Einlesens an einer echten Schnittstelle, mit Attrappe des
// Öffnen-Dialogs. `aufrufe.auftraege` zählt die Aufträge an die Schnittstelle.
function csvAufbau({ wurzel, kopf }, naehte = {}) {
  const sicht = sichtFuer(kopf);
  const { s, wiederanlauf } = schnittstelle(sicht, naehte);
  const aufrufe = { auftraege: 0 };
  const gezaehlt = {
    ...s,
    fuehreAuftragAus: async (w, auftrag) => {
      aufrufe.auftraege += 1;
      return s.fuehreAuftragAus(w, auftrag);
    },
  };
  const kanaele = new Map();
  const quelle = lege(wurzel, 'quelle/daten.csv', 'Titel;Menge\r\nZweite;2\r\nDritte;3\r\n');
  registerDatabaseCsvImportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [quelle] }) },
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: () => sicht(),
      bufferTextFor: () => null,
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
  return { ruf, aufrufe, wiederanlauf, s };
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

function protokolle(wurzel) {
  try {
    return fs
      .readdirSync(path.join(wurzel, DEFAULT_LOCK_FOLDER_NAME))
      .filter((name) => name.startsWith(ABSICHT_PRAEFIX));
  } catch {
    return [];
  }
}

function anlegen(...titelListe) {
  return titelListe.map((t, i) => ({
    tabelle: 'Notizen.md',
    art: 'create',
    werte: { Titel: t, Menge: String(i + 2) },
  }));
}

// Ein Wurf, den kein benannter Fang der Schritte nach der Marke abfängt: Schon
// das Lesen seines Codes wirft. So steht er für einen Wurf beim Lösen einer
// Schattenkopie, der keine eigene Naht hat.
function wurfOhneLesbarenCode() {
  const fehler = new Error('gestellter Wurf');
  Object.defineProperty(fehler, 'code', {
    get() {
      throw new Error('gestellter Wurf beim Lesen des Codes');
    },
  });
  return fehler;
}

// Das erste Umbenennen nach der Marke wirft so, jedes weitere gelingt.
function benenneUmWirftEinmal() {
  let umbenennungen = 0;
  return async (von, nach, opts) => {
    umbenennungen += 1;
    if (umbenennungen === 1) throw wurfOhneLesbarenCode();
    return benenneUmMitWiederholung(von, nach, opts);
  };
}

// Das Zurückgeben am Ende des Auftrags wirft einmal, ohne etwas zurückzugeben.
function gibZurueckWirftEinmal() {
  let geworfen = false;
  return async (verwaltung, wurzel, genommen) => {
    if (!geworfen) {
      geworfen = true;
      throw Object.assign(new Error('gestellter Wurf beim Zurückgeben'), { code: 'EIO' });
    }
    return verwaltung.gibZurueck(wurzel, genommen);
  };
}

// --- AK1: Wurf nach der Marke ------------------------------------------------------------

describe('Schreib-Schnittstelle: Wurf nach der Marke (4T-002853, AK1)', () => {
  it('Wurf in den Schritten nach der Marke, Protokoll liegt: «teilweise geschrieben», der nächste Auftrag schreibt zu Ende', async () => {
    const b = bereich();
    const { s } = schnittstelle(sichtFuer(b.kopf), {
      klammer: { benenneUm: benenneUmWirftEinmal() },
    });

    const erste = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(erste.ok).toBe(false);
    expect(erste.code).toBe(LAGEN.teilweiseGeschrieben);
    expect(erste.code).not.toBe(LAGEN.gesperrt);
    expect(erste.lagen[0]).toMatchObject({
      grundCode: LAGEN.unerwartet,
      grund: 'gestellter Wurf beim Lesen des Codes',
    });
    expect(fs.existsSync(erste.lagen[0].protokoll)).toBe(true);
    // Vor dem Wiederanlauf: noch nichts in der Tabelle, das Protokoll liegt.
    expect(titel(b.kopf)).toEqual(['Erste']);
    expect(protokolle(b.wurzel)).toHaveLength(1);

    // Der nächste Auftrag an denselben Bereich schreibt den ersten zu Ende und
    // läuft danach selbst, ohne Neustart und ohne an den eigenen
    // stehen gebliebenen Sperren zu scheitern.
    const zweite = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Dritte') });
    expect(zweite.ok, JSON.stringify(zweite.lagen)).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite', 'Dritte']);
    expect(protokolle(b.wurzel)).toEqual([]);
  });

  it('Wurf beim Zurückgeben nach dem Löschen des Protokolls: der Auftrag ist gelungen', async () => {
    const b = bereich();
    const { s } = schnittstelle(sichtFuer(b.kopf), { gibZurueck: gibZurueckWirftEinmal() });

    const ergebnis = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(ergebnis.ok, JSON.stringify(ergebnis.lagen)).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite']);
    expect(fs.readFileSync(belegPfadFuer(b.kopf), 'utf8')).toContain('kind="create"');
    expect(protokolle(b.wurzel)).toEqual([]);
    // Review, Befund 1: Der Hinweis der Klammer erreicht den Aufrufer.
    expect(ergebnis.sperrenNichtZurueck).toEqual({ grund: 'EIO' });
  });

  it('Wurf beim Zurückgeben mit unlesbarem Grund: der Auftrag bleibt gelungen (Review, Befund 3)', async () => {
    const b = bereich();
    let geworfen = false;
    const { s } = schnittstelle(sichtFuer(b.kopf), {
      gibZurueck: async (verwaltung, wurzel, genommen) => {
        if (!geworfen) {
          geworfen = true;
          throw wurfOhneLesbarenCode();
        }
        return verwaltung.gibZurueck(wurzel, genommen);
      },
    });

    const ergebnis = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(ergebnis.ok, JSON.stringify(ergebnis.lagen)).toBe(true);
    expect(ergebnis.sperrenNichtZurueck).toEqual({ grund: 'Grund des Fehlers nicht lesbar' });
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite']);
    expect(protokolle(b.wurzel)).toEqual([]);
  });

  it('Wurf nach dem ersten Umbenennen: die Lage nennt die bereits geschriebene Datei (Review, Befund 2)', async () => {
    const b = bereich();
    const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
    verwaltungen.push(sperrVerwaltung);
    let umbenennungen = 0;
    const klammer = erzeugeAbsichtsProtokoll({
      sperrVerwaltung,
      ...KONFIG,
      benenneUm: async (von, nach, opts) => {
        umbenennungen += 1;
        if (umbenennungen === 2) throw wurfOhneLesbarenCode();
        return benenneUmMitWiederholung(von, nach, opts);
      },
    });
    const erste = path.join(b.wurzel, 'Eins.md');
    const zweite = path.join(b.wurzel, 'Zwei.md');

    const ergebnis = await klammer.fuehreAuftragDurch({
      bereichsWurzel: b.wurzel,
      sperren: [
        { art: ART_CHANGE_LOG, tabelle: 'Eins.md' },
        { art: ART_CHANGE_LOG, tabelle: 'Zwei.md' },
      ],
      vorbereiten: async () => ({
        ok: true,
        vorgang: 8,
        zeitpunkt: ZEITPUNKT,
        herkunft: HERKUNFT,
        plan: {
          dateien: [
            { pfad: erste, tabelle: 'Eins.md', gelesen: null, neu: 'eins\n', anlegen: true },
            { pfad: zweite, tabelle: 'Zwei.md', gelesen: null, neu: 'zwei\n', anlegen: true },
          ],
          belege: [],
        },
        ergebnis: { beruehrteTabellen: [] },
      }),
    });

    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe(LAGEN.teilweiseGeschrieben);
    expect(ergebnis.lagen[0]).toMatchObject({
      grundCode: LAGEN.unerwartet,
      geschriebeneDateien: [erste],
      angefuegteBelege: [],
    });
    expect(fs.readFileSync(erste, 'utf8')).toBe('eins\n');
    expect(fs.existsSync(ergebnis.lagen[0].protokoll)).toBe(true);
  });

  it('die Klammer meldet die nicht zurückgegebenen Sperren als Hinweis am gelungenen Auftrag', async () => {
    const b = bereich();
    const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
    verwaltungen.push(sperrVerwaltung);
    const wirft = gibZurueckWirftEinmal();
    const klammer = erzeugeAbsichtsProtokoll({
      sperrVerwaltung: {
        nimmGeordnet: (w, g) => sperrVerwaltung.nimmGeordnet(w, g),
        gibZurueck: (w, g) => wirft(sperrVerwaltung, w, g),
      },
      ...KONFIG,
    });
    const pfad = path.join(b.wurzel, 'Neu.md');

    const ergebnis = await klammer.fuehreAuftragDurch({
      bereichsWurzel: b.wurzel,
      sperren: [{ art: ART_CHANGE_LOG, tabelle: 'Neu.md' }],
      vorbereiten: async () => ({
        ok: true,
        vorgang: 7,
        zeitpunkt: ZEITPUNKT,
        herkunft: HERKUNFT,
        plan: {
          dateien: [{ pfad, tabelle: 'Neu.md', gelesen: null, neu: 'neu\n', anlegen: true }],
          belege: [],
        },
        ergebnis: { beruehrteTabellen: [] },
      }),
    });

    expect(ergebnis.ok, JSON.stringify(ergebnis.lagen)).toBe(true);
    expect(ergebnis.protokoll).toBeNull();
    expect(ergebnis.sperrenNichtZurueck).toEqual({ grund: 'EIO' });
    expect(fs.readFileSync(pfad, 'utf8')).toBe('neu\n');
  });

  it('Wurf in der Verdichtung: der Auftrag ist gelungen, die Verdichtung je Tabelle als ausgeblieben gemeldet', async () => {
    const b = bereich();
    const { s } = schnittstelle(sichtFuer(b.kopf), {
      belegSperreFuer: () => {
        throw new Error('gestellter Wurf in der Verdichtung');
      },
    });

    const ergebnis = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(ergebnis.ok, JSON.stringify(ergebnis.lagen)).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite']);
    expect(ergebnis.verdichtung).toEqual([
      {
        pfad: belegPfadFuer(b.kopf),
        verdichtet: false,
        grund: 'gestellter Wurf in der Verdichtung',
        code: LAGEN.unerwartet,
      },
    ]);
  });

  it('Wurf in der Verdichtung mit unlesbarem Grund: der Auftrag bleibt gelungen (Sicherheits-Review, Randnotiz)', async () => {
    const b = bereich();
    const unlesbar = {};
    Object.defineProperty(unlesbar, 'message', {
      get() {
        throw new Error('Grund nicht lesbar');
      },
    });
    const { s } = schnittstelle(sichtFuer(b.kopf), {
      belegSperreFuer: () => {
        throw unlesbar;
      },
    });

    const ergebnis = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(ergebnis.ok, JSON.stringify(ergebnis.lagen)).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite']);
    expect(ergebnis.verdichtung).toEqual([
      {
        pfad: belegPfadFuer(b.kopf),
        verdichtet: false,
        grund: 'Grund des Fehlers nicht lesbar',
        code: LAGEN.unerwartet,
      },
    ]);
  });
});

// --- AK2: Wurf vor der Marke -------------------------------------------------------------

describe('Schreib-Schnittstelle: Wurf vor der Marke (4T-002853, AK2)', () => {
  it('Wurf beim Nehmen der Sperren: «Sperre nicht erlangt», Zieldateien unverändert, kein Protokoll', async () => {
    const b = bereich();
    const vorher = fs.readFileSync(b.kopf, 'utf8');
    const { s } = schnittstelle(sichtFuer(b.kopf), {
      nimm: () => {
        throw new Error('gestellter Wurf vor der Marke');
      },
    });

    const ergebnis = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe(LAGEN.gesperrt);
    expect(ergebnis.lagen[0].grund).toBe('gestellter Wurf vor der Marke');
    expect(fs.readFileSync(b.kopf, 'utf8')).toBe(vorher);
    expect(fs.existsSync(belegPfadFuer(b.kopf))).toBe(false);
    expect(protokolle(b.wurzel)).toEqual([]);
  });
});

// --- 4T-003263: Wurf beim Lesen eines Fehler-Grundes rund um das Setzen der Marke --------

function istProtokollPfad(pfad) {
  return path.basename(String(pfad)).startsWith(ABSICHT_PRAEFIX);
}

// Das Protokoll entsteht, und erst danach wirft die Naht einen Fehler, dessen
// Code sich nicht lesen lässt: Beim Setzen der Marke liegt es also schon da.
function klammerMitProtokollWurf({ liegt = true } = {}) {
  let einmal = true;
  return {
    fsp: {
      ...fs.promises,
      writeFile: async (pfad, ...rest) => {
        if (!einmal || !istProtokollPfad(pfad)) return fs.promises.writeFile(pfad, ...rest);
        einmal = false;
        if (liegt) await fs.promises.writeFile(pfad, ...rest);
        throw wurfOhneLesbarenCode();
      },
    },
  };
}

// Das Durchschreiben des eigenen, schon angelegten Protokolls wirft ebenso.
async function durchschreibenWirftAmProtokoll(pfad) {
  if (istProtokollPfad(pfad)) throw wurfOhneLesbarenCode();
}

describe('Schreib-Schnittstelle: Wurf beim Lesen des Grundes, die Marke liegt (4T-003263)', () => {
  it('AK2 Anlegen wirft, das Protokoll liegt: «teilweise geschrieben», der nächste Auftrag schreibt zu Ende', async () => {
    const b = bereich();
    const { s } = schnittstelle(sichtFuer(b.kopf), { klammer: klammerMitProtokollWurf() });

    const erste = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(erste.ok).toBe(false);
    expect(erste.code).toBe(LAGEN.teilweiseGeschrieben);
    expect(protokolle(b.wurzel)).toHaveLength(1);
    expect(titel(b.kopf)).toEqual(['Erste']);

    const zweite = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Dritte') });
    expect(zweite.ok, JSON.stringify(zweite.lagen)).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite', 'Dritte']);
    expect(protokolle(b.wurzel)).toEqual([]);
  });

  it('AK2 Durchschreiben wirft, das Zurückziehen auch: «teilweise geschrieben», das Protokoll bleibt', async () => {
    const b = bereich();
    const fsp = {
      ...fs.promises,
      unlink: async (pfad) => {
        if (istProtokollPfad(pfad)) throw wurfOhneLesbarenCode();
        return fs.promises.unlink(pfad);
      },
    };
    const { s } = schnittstelle(sichtFuer(b.kopf), {
      klammer: { fsp, durchschreiben: durchschreibenWirftAmProtokoll },
    });

    const ergebnis = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe(LAGEN.teilweiseGeschrieben);
    expect(protokolle(b.wurzel)).toHaveLength(1);
  });

  it('Durchschreiben wirft, das Zurückziehen gelingt: abgewiesen, und es liegt keine Marke', async () => {
    const b = bereich();
    const vorher = fs.readFileSync(b.kopf, 'utf8');
    const { s } = schnittstelle(sichtFuer(b.kopf), {
      klammer: { durchschreiben: durchschreibenWirftAmProtokoll },
    });

    const ergebnis = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });

    expect(ergebnis.ok).toBe(false);
    expect(ergebnis.code).toBe(LAGEN.schreibenFehlgeschlagen);
    expect(protokolle(b.wurzel)).toEqual([]);
    expect(fs.readFileSync(b.kopf, 'utf8')).toBe(vorher);
  });

  it('Anlegen wirft, ohne dass ein Protokoll entstand: abgewiesen, keine Marke, nächster Auftrag frei', async () => {
    const b = bereich();
    const { s } = schnittstelle(sichtFuer(b.kopf), {
      klammer: klammerMitProtokollWurf({ liegt: false }),
    });

    const erste = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Zweite') });
    expect(erste.ok).toBe(false);
    expect(erste.code).toBe(LAGEN.schreibenFehlgeschlagen);
    expect(protokolle(b.wurzel)).toEqual([]);
    // Keine Schattenkopie bleibt liegen.
    expect(fs.readdirSync(b.wurzel).filter((n) => /Notizen\.md./.test(n))).toEqual([]);

    const zweite = await s.fuehreAuftragAus(b.wurzel, { anweisungen: anlegen('Dritte') });
    expect(zweite.ok, JSON.stringify(zweite.lagen)).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Dritte']);
  });
});

// --- AK3: Einlesen einer CSV-Datei -------------------------------------------------------

describe('CSV einlesen: Wurf nach dem Schreiben legt nichts doppelt an (4T-002853, AK3)', () => {
  it('Wurf nach der Marke, Protokoll liegt: Schreiben begonnen, kein zweiter Auftrag, nach dem Wiederanlauf jeder Datensatz genau einmal', async () => {
    const b = bereich();
    const k = csvAufbau(b, { klammer: { benenneUm: benenneUmWirftEinmal() } });
    const { offen, plan } = await oeffneUndPlane(k);

    const erste = await anwenden(k, offen, plan);
    expect(erste).toEqual({ ok: false, code: 'csvSchreibenBegonnen' });
    expect(await anwenden(k, offen, plan)).toEqual({ ok: false, code: 'csvSchreibenBegonnen' });
    expect(k.aufrufe.auftraege).toBe(1);

    // Zahl der Datensätze vor und nach dem Wiederanlauf.
    expect(titel(b.kopf)).toEqual(['Erste']);
    expect((await k.wiederanlauf.raeumeAuf(b.wurzel)).ok).toBe(true);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite', 'Dritte']);
    expect(protokolle(b.wurzel)).toEqual([]);
  });

  it('Wurf beim Zurückgeben nach dem Löschen des Protokolls: eingelesen, ein zweites Anwenden nicht angenommen', async () => {
    const b = bereich();
    const k = csvAufbau(b, { gibZurueck: gibZurueckWirftEinmal() });
    const { offen, plan } = await oeffneUndPlane(k);

    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(true);
    expect(antwort.bericht.angelegt).toBe(2);
    expect((await anwenden(k, offen, plan)).code).toBe('csvVorgangUnbekannt');
    expect(k.aufrufe.auftraege).toBe(1);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite', 'Dritte']);
  });

  it('Wurf in der Verdichtung: eingelesen, jeder Datensatz genau einmal', async () => {
    const b = bereich();
    const k = csvAufbau(b, {
      belegSperreFuer: () => {
        throw new Error('gestellter Wurf in der Verdichtung');
      },
    });
    const { offen, plan } = await oeffneUndPlane(k);

    const antwort = await anwenden(k, offen, plan);
    expect(antwort.ok).toBe(true);
    expect(k.aufrufe.auftraege).toBe(1);
    expect(titel(b.kopf)).toEqual(['Erste', 'Zweite', 'Dritte']);
  });
});

// --- Review, Befund 1: Der Hinweis erreicht auch den Auftrag an der Definition ---------

describe('Schema-Auftrag: Hinweis auf nicht zurückgegebene Sperren (4T-002853, Review)', () => {
  it('ein Wurf beim Zurückgeben nach dem Löschen des Protokolls kommt als Hinweis am gelungenen Auftrag an', async () => {
    const b = bereich();
    const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
    verwaltungen.push(sperrVerwaltung);
    const wirft = gibZurueckWirftEinmal();
    const klammer = erzeugeAbsichtsProtokoll({
      sperrVerwaltung: {
        nimmGeordnet: (w, g) => sperrVerwaltung.nimmGeordnet(w, g),
        gibZurueck: (w, g) => wirft(sperrVerwaltung, w, g),
      },
      ...KONFIG,
    });
    const schema = erzeugeSchemaAuftrag({
      sperrVerwaltung,
      absichtsProtokoll: klammer,
      wiederanlauf: erzeugeWiederanlauf({
        sperrVerwaltung,
        ...KONFIG,
        erweiterungAktiv: () => true,
        laeuft: (v) => klammer.laeuft(v),
      }),
      erweiterungAktiv: () => true,
      rechteFuer: async () => ({ status: 'ready', rolle: null, rechte: {} }),
      ungespeichert: () => false,
      jetzt: () => ZEITPUNKT,
      herkunft: () => HERKUNFT,
      warteAbstaende: [],
    });

    const ergebnis = await schema.fuehreAus(b.wurzel, {
      tabelle: 'Notizen.md',
      schritt: { art: 'addField', name: 'Ort', typ: 'string', stelle: 1 },
    });

    expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    expect(ergebnis.sperrenNichtZurueck).toEqual({ grund: 'EIO' });
    expect(fs.readFileSync(b.kopf, 'utf8')).toContain('- name: Ort');
    expect(protokolle(b.wurzel)).toEqual([]);
  });
});
