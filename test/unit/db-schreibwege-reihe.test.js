// 4T-002874 (Epic 3E-000451, Story 4S-001262): Die vier Datenbank-Wege
// schreiben über den Baustein der Reihe je Datei
// (src/main/documents/schreib-reihe.js; Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 4, Wege W13 bis W16):
//
// - W13, der Datenbank-Auftrag (`fuehreAuftragDurch` in
//   src/main/database/intent-log.js), fährt Schattenkopien, Vergleich, Marke und
//   Umbenennen im einen Platz aller seiner Dateien; der Wiederanlauf
//   (src/main/database/intent-recovery.js) nimmt denselben Platz.
// - W14, das Eröffnen einer Neuanlage (`eroeffneNeuanlage` in
//   src/main/database/record-auftrag.js), liest und schreibt die Kopf-Datei im
//   Platz.
// - W15, die Verdichtung (`verdichteBeiBedarf` in
//   src/main/database/change-log.js), und W16, das Ziehen der Vorgangs-Kennung
//   (`zieheVorgang` in src/main/database/vorgangs-kennung.js), schreiben im
//   Platz über `ersetzeVerglichen`.
//
// **Die feste Ordnung:** erst die Sperren der Datenbank, dann der Platz, nie
// umgekehrt. Geprüft wird sie an der Sperr-Verwaltung selbst: Jeder Aufruf, der
// eine Sperre der Datenbank nimmt, fragt beim Baustein nach, ob er gerade in
// einem Platz läuft (`liegtImPlatz`, mit Gegenprobe).
//
// **Die kurze Schreib-Sperre** wird über `setzeSperrFassung` als belegt
// gestellt; nach jedem Fall gilt wieder die Fassung der Plattform. Die Module
// werden über `createRequire` geladen, damit Prüfung und Baustein dieselbe
// Tafel der Plätze sehen.
//
// Ohne Oberfläche, nur Dateien im Temp-Ordner; jeder Fall räumt seinen Ordner.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { erzeugeSchreibSchnittstelle } = require('../../src/main/database/record-auftrag.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const {
  erzeugeAbsichtsProtokoll,
  ABSICHT_PRAEFIX,
} = require('../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require('../../src/main/database/intent-recovery.js');
const {
  zieheVorgang,
  vorgangsDateiPfad,
  VORGANG_CODES,
} = require('../../src/main/database/vorgangs-kennung.js');
const {
  belegPfadFuer,
  schreibeBeleg,
  verdichteBeiBedarf,
  VERDICHTUNG_GRUENDE,
  _drosselLeeren,
} = require('../../src/main/database/change-log.js');
const { DEFAULT_LOCK_FOLDER_NAME } = require('../../src/shared/database/lock-folder-name.js');
const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');

const {
  inDerReihe,
  imPlatz,
  ersetzeVerglichen,
  setzeSperrFassung,
  setzeDefinitionsPruefung,
  schluesselFuer,
  STANDARD_SPERR_FASSUNG,
  _tafelGroesse,
  _vorgaengeAm,
  _ruecksetzenFuerPruefungen,
} = reihe;

// --- Aufbau ------------------------------------------------------------------------------

let tmpDirs = [];
let verwaltungen = [];

afterEach(async () => {
  try {
    await vi.waitFor(() => expect(_tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    _ruecksetzenFuerPruefungen();
    // Das Rücksetzen stellt die leere Fassung ein; die Fälle laufen mit der
    // der Plattform, wie die Anwendung.
    setzeSperrFassung(STANDARD_SPERR_FASSUNG);
  }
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

const ZEITPUNKT = '2026-11-27T08:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-027' };
const KONFIG = { leseKonfig: async () => undefined };

function tabelle(ort = 'Basel', grenzen = null) {
  return [
    '---',
    'db-table:',
    '  fields:',
    '    - name: Name',
    '    - name: Ort',
    ...(grenzen === null
      ? []
      : [
          '  changeLog:',
          `    maxBytes: ${grenzen.maxBytes}`,
          `    maxPerRecord: ${grenzen.maxPerRecord}`,
        ]),
    '  lastId: 1',
    '---',
    '',
    '```perspective-records',
    '|- id="r-00001"',
    '| Anna',
    `| ${ort}`,
    '```',
    '',
  ].join('\n');
}

const umzug = (von, nach) => ({
  tabelle: 'Kunden.md',
  art: 'update',
  id: 'r-00001',
  erwartet: { Name: 'Anna', Ort: von },
  werte: { Ort: nach },
});

const lies = (pfad) => fs.readFileSync(pfad, 'utf8');

function bereich(inhalt = tabelle()) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-db-reihe-'));
  tmpDirs.push(wurzel);
  const kunden = path.join(wurzel, 'Kunden.md');
  fs.writeFileSync(kunden, inhalt, 'utf8');
  return { wurzel, kunden };
}

const sperrOrdner = (wurzel) => path.join(wurzel, DEFAULT_LOCK_FOLDER_NAME);
const protokolleIn = (wurzel) =>
  fs.existsSync(sperrOrdner(wurzel))
    ? fs.readdirSync(sperrOrdner(wurzel)).filter((n) => n.startsWith(ABSICHT_PRAEFIX))
    : [];

function signal() {
  let fertig;
  const versprechen = new Promise((r) => {
    fertig = r;
  });
  return { versprechen, fertig };
}

// Wartet, bis am Platz von `pfad` genau `anzahl` Vorgänge halten oder warten.
async function stehenAn(pfad, anzahl) {
  const schluessel = await schluesselFuer(pfad);
  await vi.waitFor(() => expect(_vorgaengeAm(schluessel)).toBe(anzahl), {
    timeout: 2000,
    interval: 2,
  });
}

// Hält den Platz von `pfad`, bis `frei` erfüllt ist, und führt davor `darin`
// aus. Liefert das Versprechen des Halters und das Signal «hält».
function halte(pfad, frei, darin = () => {}) {
  const haelt = signal();
  const lauf = inDerReihe(pfad, async () => {
    haelt.fertig();
    await frei;
    darin();
  });
  return { lauf, haelt: haelt.versprechen };
}

// Die Sonde der festen Ordnung: Läuft der Aufrufer in einem Platz, wirft
// `imPlatz` für eine fremde Datei den Wiedereintritt; sonst läuft er durch.
const SONDE = path.join(os.tmpdir(), 'em4me-db-reihe-sonde.md');
async function liegtImPlatz() {
  try {
    await imPlatz(SONDE, () => null);
    return false;
  } catch (err) {
    if (/ruft die Reihe erneut auf/.test(String(err && err.message))) return true;
    throw err;
  }
}

// Eine Sperr-Verwaltung, deren nehmende Aufrufe festhalten, ob sie in einem
// Platz der Reihe laufen. Zurückgeben ist im Platz erlaubt und wird nicht
// festgehalten.
function beobachteteVerwaltung() {
  const echt = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(echt);
  const aufrufe = [];
  const merke = async (wer) => aufrufe.push({ wer, imPlatz: await liegtImPlatz() });
  const nehmend =
    (wer, fn) =>
    async (...args) => {
      await merke(wer);
      return fn(...args);
    };
  const naht =
    (wer, erzeuge) =>
    (...args) => {
      const echteNaht = erzeuge(...args);
      return nehmend(wer, echteNaht);
    };
  return {
    echt,
    aufrufe,
    verwaltung: {
      ...echt,
      nimm: nehmend('nimm', echt.nimm),
      brich: nehmend('brich', echt.brich),
      nimmGeordnet: nehmend('nimmGeordnet', echt.nimmGeordnet),
      mitSperren: nehmend('mitSperren', echt.mitSperren),
      belegSperreFuer: naht('belegSperre', echt.belegSperreFuer),
      zaehlerSperreFuer: naht('zaehlerSperre', echt.zaehlerSperreFuer),
    },
  };
}

// Die echte Schreib-Schnittstelle mit Klammer und Wiederanlauf, wie in der
// Verdrahtung (Muster `schnittstelle` in test/unit/db-rest-fenster-verlust.test.js).
function prozess(o = {}) {
  const sperrVerwaltung = o.verwaltung || erzeugeSperrVerwaltung(KONFIG);
  if (!o.verwaltung) verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG, ...o.klammer });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
    herkunft: () => HERKUNFT,
  });
  const db = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    ...o.schnittstelle,
  });
  return { db, wiederanlauf, sperrVerwaltung };
}

// Stellt die kurze Schreib-Sperre für die genannten Datei-Namen als belegt,
// `mal` Mal je Datei (`Infinity` für dauerhaft); die übrigen sind frei.
function belegteSchreibSperre(namen, mal = Infinity) {
  const anfragen = [];
  const rest = new Map(namen.map((n) => [n, mal]));
  setzeSperrFassung({
    nimmSperren: async (pfade) => {
      const name = path.basename(pfade[0]);
      anfragen.push(name);
      if ((rest.get(name) || 0) > 0) {
        rest.set(name, rest.get(name) - 1);
        return { ok: false, reason: 'busy' };
      }
      return { ok: true, freigeben: () => {} };
    },
  });
  return anfragen;
}

async function baueBelege(tabellenPfad, anzahl) {
  for (let i = 0; i < anzahl; i++)
    await schreibeBeleg(
      tabellenPfad,
      {
        art: i === 0 ? 'create' : 'update',
        id: 'r-00001',
        vorgang: String(i + 1),
        felder: [{ name: 'Ort', alt: i === 0 ? null : `w${i - 1}`, neu: `w${i}` }],
      },
      { jetzt: () => ZEITPUNKT, herkunft: HERKUNFT },
    );
}

const KLEINE_GRENZEN = { grenzen: { maxBytes: 200, maxPerRecord: 4 } };

// --- Die Sonde ---------------------------------------------------------------------------

describe('Sonde der festen Ordnung (Gegenprobe)', () => {
  it('erkennt einen Platz und das Fehlen eines Platzes', async () => {
    expect(await liegtImPlatz()).toBe(false);
    const b = bereich();
    expect(await inDerReihe(b.kunden, () => liegtImPlatz())).toBe(true);
  });
});

// --- Feste Ordnung -----------------------------------------------------------------------

describe('Feste Ordnung: keine Sperre der Datenbank im Platz (4T-002874, Plan-Punkt 9)', () => {
  it('W13 mit W16 und W15: Auftrag samt Kennung und Verdichtung nimmt jede Sperre vor dem Platz', async () => {
    const b = bereich(tabelle('Basel', KLEINE_GRENZEN.grenzen));
    // Vorhandene Belege über den Grenzen: Der Auftrag stößt die Verdichtung
    // an; sie läuft nach dem Auftrag, außerhalb seines Platzes, ohne
    // Wiedereintritt (Plan-Punkt 9, letzter Fall).
    await baueBelege(b.kunden, 10);
    _drosselLeeren();
    const beob = beobachteteVerwaltung();
    const { db } = prozess({ verwaltung: beob.verwaltung });

    const ergebnis = await db.fuehreAuftragAus(b.wurzel, { anweisungen: [umzug('Basel', 'Chur')] });

    expect(ergebnis, JSON.stringify(ergebnis.lagen)).toMatchObject({ ok: true });
    expect(ergebnis.verdichtung).toEqual([
      expect.objectContaining({ verdichtet: true, code: null }),
    ]);
    expect(lies(b.kunden)).toContain('| Chur');

    const wer = new Set(beob.aufrufe.map((a) => a.wer));
    expect(wer).toEqual(new Set(['nimmGeordnet', 'zaehlerSperre', 'belegSperre']));
    expect(beob.aufrufe.filter((a) => a.imPlatz)).toEqual([]);
  });

  it('W14: das Eröffnen einer Neuanlage nimmt die Beleg-Sperre vor dem Platz', async () => {
    const b = bereich();
    const beob = beobachteteVerwaltung();
    const { db } = prozess({ verwaltung: beob.verwaltung });

    const eroeffnet = await db.eroeffneNeuanlage(b.wurzel, 'Kunden.md');
    expect(eroeffnet, JSON.stringify(eroeffnet.lagen)).toMatchObject({
      ok: true,
      kennung: 'r-00002',
    });
    expect(lies(b.kunden)).toContain('lastId: 2');
    expect(beob.aufrufe.map((a) => a.wer)).toContain('mitSperren');
    expect(beob.aufrufe.filter((a) => a.imPlatz)).toEqual([]);
  });

  it('Wiederanlauf: nimmt seine Sperren vor dem Platz und schreibt im Platz zu Ende', async () => {
    const b = bereich();
    // Ein Auftrag, der nach der Marke am ersten Umbenennen abbricht, lässt das
    // Protokoll stehen (Muster «werfen» in test/unit/db-intent-recovery.test.js).
    const abbrechend = prozess({
      klammer: {
        benenneUm: async () => {
          throw Object.assign(new Error('gestellter Abbruch (EIO)'), { code: 'EIO' });
        },
      },
    });
    const abgebrochen = await abbrechend.db.fuehreAuftragAus(b.wurzel, {
      anweisungen: [umzug('Basel', 'Chur')],
    });
    expect(abgebrochen.code).toBe('auftragTeilweiseGeschrieben');
    expect(protokolleIn(b.wurzel)).toHaveLength(1);

    // Der Neustart, beobachtet, während ein anderer Schreibweg den Platz der
    // Tabellen-Datei hält: Der Wiederanlauf wartet dort und schreibt nichts.
    const beob = beobachteteVerwaltung();
    const neu = prozess({ verwaltung: beob.verwaltung });
    const frei = signal();
    const halter = halte(b.kunden, frei.versprechen);
    await halter.haelt;
    const aufraeumen = neu.wiederanlauf.raeumeAuf(b.wurzel);
    await stehenAn(b.kunden, 2);
    expect(lies(b.kunden)).not.toContain('| Chur');
    frei.fertig();
    await halter.lauf;

    expect((await aufraeumen).ok).toBe(true);
    expect(lies(b.kunden)).toContain('| Chur');
    expect(protokolleIn(b.wurzel)).toEqual([]);
    expect(beob.aufrufe.length).toBeGreaterThan(0);
    expect(beob.aufrufe.filter((a) => a.imPlatz)).toEqual([]);
  });
});

// --- Fremde Änderung zwischen Lesen und Schreiben ---------------------------------------

describe('Fremde Änderung zwischen Lesen und Schreiben (4T-002874, Plan-Punkt 9)', () => {
  it('W13: der Auftrag wartet in der Reihe und weist die dort gefundene Änderung vor der Marke ab', async () => {
    const b = bereich();
    const { db } = prozess();
    const fremd = tabelle('Genf');
    const frei = signal();
    const halter = halte(b.kunden, frei.versprechen, () =>
      fs.writeFileSync(b.kunden, fremd, 'utf8'),
    );
    await halter.haelt;

    const auftrag = db.fuehreAuftragAus(b.wurzel, { anweisungen: [umzug('Basel', 'Chur')] });
    // Gelesen hat der Auftrag in seiner Vorbereitung; jetzt wartet er am Platz.
    await stehenAn(b.kunden, 2);
    frei.fertig();
    await halter.lauf;
    const ergebnis = await auftrag;

    expect(ergebnis).toMatchObject({ ok: false, code: 'auftragSchreibenFehlgeschlagen' });
    expect(ergebnis.lagen[0]).toMatchObject({ datei: b.kunden, grund: 'conflict' });
    expect(lies(b.kunden)).toBe(fremd);
    expect(fs.existsSync(belegPfadFuer(b.kunden))).toBe(false);
    expect(protokolleIn(b.wurzel)).toEqual([]);
  });

  it('W14: das Eröffnen liest erst im Platz und zieht auf dem frischen Stand', async () => {
    const b = bereich();
    const { db } = prozess();
    const frei = signal();
    const halter = halte(b.kunden, frei.versprechen, () =>
      fs.writeFileSync(b.kunden, lies(b.kunden).replace('lastId: 1', 'lastId: 7'), 'utf8'),
    );
    await halter.haelt;

    const eroeffnen = db.eroeffneNeuanlage(b.wurzel, 'Kunden.md');
    await stehenAn(b.kunden, 2);
    frei.fertig();
    await halter.lauf;

    expect(await eroeffnen).toMatchObject({ ok: true, kennung: 'r-00008' });
    expect(lies(b.kunden)).toContain('lastId: 8');
  });

  it('W14: eine Änderung an der Reihe vorbei zwischen Lesen und Schreiben wird abgewiesen', async () => {
    const b = bereich();
    const fremd = tabelle('Genf');
    const { db } = prozess({
      schnittstelle: {
        ersetzen: async (ziel, inhalt, opts) => {
          fs.writeFileSync(ziel, fremd, 'utf8');
          return ersetzeVerglichen(ziel, inhalt, opts);
        },
      },
    });

    const eroeffnet = await db.eroeffneNeuanlage(b.wurzel, 'Kunden.md');
    expect(eroeffnet).toMatchObject({ ok: false, code: 'auftragSchreibenFehlgeschlagen' });
    expect(eroeffnet.lagen[0]).toMatchObject({ grund: 'conflict' });
    expect(lies(b.kunden)).toBe(fremd);
  });

  it('W15: die Verdichtung unterbleibt bei einer fremden Änderung der Beleg-Datei', async () => {
    const b = bereich();
    await baueBelege(b.kunden, 10);
    const belegPfad = belegPfadFuer(b.kunden);
    const verwaltung = erzeugeSperrVerwaltung(KONFIG);
    verwaltungen.push(verwaltung);
    let fremd = null;

    const erg = await verdichteBeiBedarf(b.kunden, KLEINE_GRENZEN, {
      mitSperre: verwaltung.belegSperreFuer(b.wurzel, b.kunden),
      ersetzen: async (ziel, inhalt, opts) => {
        fs.appendFileSync(ziel, '\n', 'utf8');
        fremd = lies(ziel);
        return ersetzeVerglichen(ziel, inhalt, opts);
      },
    });

    expect(erg).toMatchObject({ ok: true, verdichtet: false, grund: VERDICHTUNG_GRUENDE.konflikt });
    expect(lies(belegPfad)).toBe(fremd);
  });

  it('W16: das Ziehen meldet eine fremde Änderung der Zähler-Datei', async () => {
    const b = bereich();
    const erster = await zieheVorgang(b.wurzel, { mitSperre: (arbeit) => arbeit() });
    expect(erster).toMatchObject({ ok: true });
    let fremd = null;

    const gezogen = await zieheVorgang(b.wurzel, {
      mitSperre: (arbeit) => arbeit(),
      ersetzen: async (ziel, inhalt, opts) => {
        fs.appendFileSync(ziel, '\n', 'utf8');
        fremd = lies(ziel);
        return ersetzeVerglichen(ziel, inhalt, opts);
      },
    });

    expect(gezogen).toMatchObject({ ok: false, code: VORGANG_CODES.konflikt });
    expect(lies(vorgangsDateiPfad(b.wurzel))).toBe(fremd);
  });

  it('W16: eine fehlende Zähler-Datei bei leerer Erwartung ist kein Zusammenstoß', async () => {
    const b = bereich();
    expect(fs.existsSync(vorgangsDateiPfad(b.wurzel))).toBe(false);

    const gezogen = await zieheVorgang(b.wurzel, { mitSperre: (arbeit) => arbeit() });

    expect(gezogen).toMatchObject({ ok: true });
    expect(fs.existsSync(vorgangsDateiPfad(b.wurzel))).toBe(true);
  });
});

// --- Belegte kurze Schreib-Sperre ---------------------------------------------------------

describe('Belegte kurze Schreib-Sperre (4T-002874, Plan-Punkte 3 bis 5)', () => {
  it('W13: einmal belegt, dann wiederholt und geschrieben', async () => {
    const b = bereich();
    const anfragen = belegteSchreibSperre(['Kunden.md'], 1);
    const { db } = prozess({ schnittstelle: { warteAbstaende: [1] } });

    const ergebnis = await db.fuehreAuftragAus(b.wurzel, { anweisungen: [umzug('Basel', 'Chur')] });

    expect(ergebnis, JSON.stringify(ergebnis.lagen)).toMatchObject({ ok: true });
    expect(anfragen.filter((n) => n === 'Kunden.md')).toHaveLength(2);
    expect(lies(b.kunden)).toContain('| Chur');
    expect(fs.existsSync(belegPfadFuer(b.kunden))).toBe(true);
  });

  it('W13: dauerhaft belegt, nichts geschrieben, keine Marke, keine Sperre gehalten', async () => {
    const b = bereich();
    const anfragen = belegteSchreibSperre(['Kunden.md']);
    const { db, sperrVerwaltung } = prozess({ schnittstelle: { warteAbstaende: [1, 1, 1] } });

    const ergebnis = await db.fuehreAuftragAus(b.wurzel, { anweisungen: [umzug('Basel', 'Chur')] });

    expect(ergebnis).toMatchObject({ ok: false, code: 'auftragSperreNichtErlangt' });
    expect(ergebnis.lagen[0]).toMatchObject({ grund: 'schreibSperreBelegt' });
    // Zweitblick, Befund 1: ein Anlauf mehr, nicht so viele, wie Abstände da sind.
    expect(anfragen.filter((n) => n === 'Kunden.md')).toHaveLength(2);
    expect(lies(b.kunden)).toBe(tabelle());
    expect(fs.existsSync(belegPfadFuer(b.kunden))).toBe(false);
    expect(protokolleIn(b.wurzel)).toEqual([]);
    expect(sperrVerwaltung.gehalteneSperren()).toEqual([]);
  });

  // Zweitblick, Befund 4: Eine Fassung, die Nehmen und Freigeben zählt.
  function zaehlendeSchreibSperre() {
    const z = { genommen: 0, frei: 0 };
    setzeSperrFassung({
      nimmSperren: async () => {
        z.genommen += 1;
        let offen = true;
        return {
          ok: true,
          freigeben: () => {
            if (!offen) return;
            offen = false;
            z.frei += 1;
          },
        };
      },
    });
    return z;
  }

  it('W13: die kurze Schreib-Sperre ist nach dem Schreiben frei', async () => {
    const b = bereich();
    const z = zaehlendeSchreibSperre();
    const { db } = prozess();

    const ergebnis = await db.fuehreAuftragAus(b.wurzel, { anweisungen: [umzug('Basel', 'Chur')] });

    expect(ergebnis, JSON.stringify(ergebnis.lagen)).toMatchObject({ ok: true });
    expect(z.genommen).toBeGreaterThan(0);
    expect(z.frei).toBe(z.genommen);
  });

  it('W13: die kurze Schreib-Sperre ist auch nach einem Abbruch beim Umbenennen frei', async () => {
    const b = bereich();
    const z = zaehlendeSchreibSperre();
    const { db } = prozess({
      klammer: {
        benenneUm: async () => {
          throw Object.assign(new Error('geprüft'), { code: 'EIO' });
        },
      },
    });

    const ergebnis = await db.fuehreAuftragAus(b.wurzel, { anweisungen: [umzug('Basel', 'Chur')] });

    expect(ergebnis.ok).toBe(false);
    expect(z.genommen).toBeGreaterThan(0);
    expect(z.frei).toBe(z.genommen);
  });

  it('W15: belegte Beleg-Datei, die Verdichtung unterbleibt mit dem Grund «belegt»', async () => {
    const b = bereich();
    await baueBelege(b.kunden, 10);
    const belegPfad = belegPfadFuer(b.kunden);
    const vorher = lies(belegPfad);
    belegteSchreibSperre([path.basename(belegPfad)]);
    const verwaltung = erzeugeSperrVerwaltung(KONFIG);
    verwaltungen.push(verwaltung);

    const erg = await verdichteBeiBedarf(b.kunden, KLEINE_GRENZEN, {
      mitSperre: verwaltung.belegSperreFuer(b.wurzel, b.kunden),
    });

    expect(erg).toMatchObject({ ok: true, verdichtet: false, grund: VERDICHTUNG_GRUENDE.belegt });
    expect(lies(belegPfad)).toBe(vorher);
  });

  it('W16: belegte Zähler-Datei, das Ziehen meldet «gesperrt» und schreibt nichts', async () => {
    const b = bereich();
    belegteSchreibSperre([path.basename(vorgangsDateiPfad(b.wurzel))]);

    const gezogen = await zieheVorgang(b.wurzel, { mitSperre: (arbeit) => arbeit() });

    expect(gezogen).toMatchObject({ ok: false, code: VORGANG_CODES.gesperrt });
    // Eine fehlende Zähler-Datei legt das Ziehen leer an, bevor es schreibt
    // (`klaereFehlen`, Bestand); geschrieben ist keine Kennung.
    expect(lies(vorgangsDateiPfad(b.wurzel))).toBe('');
  });
});

// 4T-002906, Plan-Punkt 7: Die Neuanlage schreibt allein `lastId`, das nicht
// zum Definitions-Anteil zählt. Der echte Schutz im Baustein antwortet dort
// «unverändert», ohne Rechte zu lesen; abgewiesen wird nichts. Aufbau wie in
// test/unit/workflow-schreibweg-reihe.test.js, Gruppe «Echter Definitions-Schutz».
describe('Echter Definitions-Schutz an der Neuanlage (4T-002874; 4T-002906, Plan-Punkt 7)', () => {
  it('W14: das Eröffnen schreibt lastId, der Schutz wird gefragt und liest keine Rechte', async () => {
    const b = bereich();
    const zaehler = { rechte: 0, fragen: 0 };
    const rechteFuer = erzeugeRechteFuer({
      tabellenSicht: () => ({
        status: 'ready',
        sicht: { dbKindsPerFile: new Map([[b.kunden, ['table']]]) },
      }),
      fsp: fs.promises,
      herkunft: () => HERKUNFT,
    });
    const schutz = erzeugeDefinitionsSchutz({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: b.wurzel } }),
      rechteFuer: async (...args) => {
        zaehler.rechte += 1;
        return rechteFuer(...args);
      },
      erweiterungAktiv: () => true,
    });
    setzeDefinitionsPruefung(async (frage) => {
      zaehler.fragen += 1;
      return schutz(frage);
    });
    const { db } = prozess();

    const eroeffnet = await db.eroeffneNeuanlage(b.wurzel, 'Kunden.md');

    expect(eroeffnet, JSON.stringify(eroeffnet.lagen)).toMatchObject({
      ok: true,
      kennung: 'r-00002',
    });
    expect(lies(b.kunden)).toContain('lastId: 2');
    expect(zaehler).toEqual({ rechte: 0, fragen: 1 });
  });
});
