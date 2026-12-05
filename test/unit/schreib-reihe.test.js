// 4T-002871 (Story 4S-001262, Epic 3E-000451): Prüfungen des zentralen
// Schreib-Bausteins src/main/documents/schreib-reihe.js.
//
// Die Module werden über `createRequire` geladen und nicht über `import`: Der
// Baustein lädt den gemeinsamen Schreibweg mit `require`, und nur so sehen
// Prüfung und Baustein dasselbe Modul-Objekt. Die Rot-Probe zu AK4 braucht
// genau das, sie schaltet den Vergleich an diesem Objekt aus.
//
// Ohne Oberfläche, nur Dateien im Temp-Ordner; jeder Fall räumt seinen Ordner.
//
// Keine Aussage hängt an einer festen Zahl von Runden: Die Schlüssel-Ermittlung
// ist echte Platten-Ein- und Ausgabe (`fs.realpath.native`). Gewartet wird auf
// die Bedingung selbst, eine Aussage «läuft noch nicht» erst, wenn der
// Wartende nachweislich an seinem Platz ansteht (`_vorgaengeAm`). Mit
// `EM4ME_PRUEF_VERZUG_MS=30` läuft die ganze Datei mit verzögerter Auflösung.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const reihe = require('../../src/main/documents/schreib-reihe.js');
const atomicWrite = require('../../src/main/documents/atomic-write.js');
const { isFilesystemCaseInsensitive, pathCompareKey } = require('../../src/shared/platform.js');

const {
  schluesselFuer,
  inDerReihe,
  imPlatz,
  ersetzeVerglichen,
  ersetzeTeileVerglichen,
  nimmSperrenImPlatz,
  mitErneutemVersuch,
  setzeDefinitionsPruefung,
  setzeSperrFassung,
  MELDUNGS_SCHLUESSEL,
  _tafelGroesse,
  _vorgaengeAm,
  _ruecksetzenFuerPruefungen,
} = reihe;

// Trennzeichen der Teil-Namen (U+2022), als Escape gegen unsichtbare Zeichen.
const TEIL = '•part-00002';

let wurzel;
let verknuepfungen;
let offeneTore;

const VERZUG_MS = Number(process.env.EM4ME_PRUEF_VERZUG_MS) || 0;

// Verzögert jede Ordner-Auflösung des Bausteins um `ms`.
function verzoegereAufloesung(ms) {
  const echt = fs.realpath.native;
  vi.spyOn(fs.realpath, 'native').mockImplementation((ordner, ...rest) => {
    setTimeout(() => echt(ordner, ...rest), ms);
  });
}

beforeEach(() => {
  wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-schreib-reihe-'));
  verknuepfungen = [];
  offeneTore = [];
  _ruecksetzenFuerPruefungen();
  if (VERZUG_MS > 0) verzoegereAufloesung(VERZUG_MS);
});

afterEach(async () => {
  // Ein roter Fall darf keinen Platz in die Folgefälle tragen: Tore öffnen,
  // die Arbeiten auslaufen lassen, Rest-Zustand verwerfen.
  for (const t of offeneTore) t.oeffnen();
  try {
    await vi.waitFor(() => expect(_tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    vi.restoreAllMocks();
    _ruecksetzenFuerPruefungen();
  }
  // Verknüpfungen zuerst lösen, damit das Löschen nicht durch sie hindurchgeht.
  for (const v of verknuepfungen) {
    try {
      fs.unlinkSync(v);
    } catch {
      // Schon gelöst: nichts zu tun.
    }
  }
  fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

function datei(name, inhalt) {
  const p = path.join(wurzel, name);
  if (inhalt !== undefined) fs.writeFileSync(p, inhalt, 'utf8');
  return p;
}

function lies(p) {
  return fs.readFileSync(p, 'utf8');
}

function tor() {
  let oeffnen;
  const offen = new Promise((r) => {
    oeffnen = r;
  });
  const t = { offen, oeffnen };
  offeneTore.push(t);
  return t;
}

// Wartet, bis die Bedingung erfüllt ist.
function bis(pruefung) {
  return vi.waitFor(pruefung, { timeout: 2000, interval: 2 });
}

// Wartet, bis am Platz von `pfad` genau `anzahl` Vorgänge halten oder warten.
async function stehenAn(pfad, anzahl) {
  const schluessel = await schluesselFuer(pfad);
  await bis(() => expect(_vorgaengeAm(schluessel)).toBe(anzahl));
}

const ticks = async (n = 20) => {
  for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r));
};

function haengt(versprechen, ms = 1000) {
  return Promise.race([
    versprechen.then(() => false),
    new Promise((r) => setTimeout(() => r(true), ms)),
  ]);
}

// Prüf-Fassung der kurzen Schreib-Sperre: meldet «belegt» für die genannten
// Grundnamen und zählt Nehmen und Freigeben.
function pruefSperre(belegt = []) {
  const protokoll = { genommen: [], freigegeben: [] };
  setzeSperrFassung({
    nimmSperren: async (pfade) => {
      const p = pfade[0];
      if (belegt.includes(path.basename(p))) return { ok: false, reason: 'busy' };
      protokoll.genommen.push(p);
      return { ok: true, freigeben: () => protokoll.freigegeben.push(p) };
    },
  });
  return protokoll;
}

describe('Schlüssel der Reihe (AK2, Plan 2 und 2a)', () => {
  it('gleichwertige Schreibweisen ergeben einen Schlüssel, verschiedene Dateien zwei', async () => {
    const a = datei('a.md', 'a');
    fs.mkdirSync(path.join(wurzel, 'unter'));
    const k = await schluesselFuer(a);
    expect(await schluesselFuer(path.join(wurzel, 'unter', '..', 'a.md'))).toBe(k);
    expect(await schluesselFuer(path.relative(process.cwd(), a))).toBe(k);
    const gross = path.join(path.dirname(a), 'A.MD');
    expect((await schluesselFuer(gross)) === k).toBe(isFilesystemCaseInsensitive());
    expect(await schluesselFuer(datei('b.md', 'b'))).not.toBe(k);
  });

  it('Teil-Datei und Begleitdatei teilen den Platz ihres Dokuments', async () => {
    const kopf = await schluesselFuer(path.join(wurzel, 'Name.md'));
    expect(await schluesselFuer(path.join(wurzel, `Name${TEIL}.md`))).toBe(kopf);
    expect(await schluesselFuer(path.join(wurzel, 'Name.mdd'))).toBe(kopf);
    expect(await schluesselFuer(path.join(wurzel, `Name${TEIL}.mdd`))).toBe(kopf);
    // Begleitdatei eines Dokuments mit anderer Markdown-Endung (Abweichung vom Plan).
    expect(await schluesselFuer(path.join(wurzel, 'Name.markdown'))).toBe(kopf);
    expect(await schluesselFuer(path.join(wurzel, 'Name.txt'))).not.toBe(kopf);
  });

  it('zwei Schreibweisen desselben Ordners über eine Verknüpfung reihen (2a)', async () => {
    const echt = path.join(wurzel, 'echt');
    const verkn = path.join(wurzel, 'verkn');
    fs.mkdirSync(echt);
    // Unter Windows eine Verzeichnis-Verknüpfung (Junction), sonst ein symbolischer Link.
    fs.symlinkSync(echt, verkn, process.platform === 'win32' ? 'junction' : 'dir');
    verknuepfungen.push(verkn);
    const ueberEcht = path.join(echt, 'x.md');
    const ueberVerkn = path.join(verkn, 'x.md');
    expect(await schluesselFuer(ueberVerkn)).toBe(await schluesselFuer(ueberEcht));

    const t = tor();
    const reihenfolge = [];
    const erster = inDerReihe(ueberEcht, async () => {
      reihenfolge.push('erster an');
      await t.offen;
      reihenfolge.push('erster aus');
    });
    await bis(() => expect(reihenfolge).toEqual(['erster an']));
    const zweiter = inDerReihe(ueberVerkn, () => reihenfolge.push('zweiter'));
    await stehenAn(ueberEcht, 2);
    expect(reihenfolge).toEqual(['erster an']);
    t.oeffnen();
    await Promise.all([erster, zweiter]);
    expect(reihenfolge).toEqual(['erster an', 'erster aus', 'zweiter']);
  });

  it('ein fehlender Ordner fällt auf den Pfad-Text zurück', async () => {
    const p = path.join(wurzel, 'fehlt', 'x.md');
    expect(await schluesselFuer(p)).toBe(pathCompareKey(path.resolve(p)));
  });
});

describe('Reihe je Datei (AK1, AK3, AK5)', () => {
  it('AK1: zwei Vorgänge auf dieselbe Datei laufen nacheinander', async () => {
    const a = datei('a.md', 'a');
    const t = tor();
    const log = [];
    const eins = inDerReihe(a, async () => {
      log.push('eins an');
      await t.offen;
      log.push('eins aus');
      return 1;
    });
    await bis(() => expect(log).toEqual(['eins an']));
    const zwei = inDerReihe(a, () => {
      log.push('zwei');
      return 2;
    });
    await stehenAn(a, 2);
    expect(log).toEqual(['eins an']);
    t.oeffnen();
    expect(await Promise.all([eins, zwei])).toEqual([1, 2]);
    expect(log).toEqual(['eins an', 'eins aus', 'zwei']);
    expect(_tafelGroesse()).toBe(0);
  });

  it('AK1: Aufrufe für dieselbe Datei laufen in Aufruf-Reihenfolge, auch ohne Pause dazwischen', async () => {
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    const log = [];
    // Verschieden viele Pfade, also verschieden lange Schlüssel-Ermittlung.
    await Promise.all([
      inDerReihe([b, a], () => log.push(1)),
      imPlatz(path.join(wurzel, 'a.mdd'), () => log.push(2)),
      inDerReihe(a, () => log.push(3)),
      imPlatz(a, () => log.push(4)),
    ]);
    expect(log).toEqual([1, 2, 3, 4]);
    expect(_tafelGroesse()).toBe(0);
  });

  it('AK1: Aufruf-Reihenfolge und Reihe halten auch bei verzögerter Ordner-Auflösung', async () => {
    if (VERZUG_MS === 0) verzoegereAufloesung(30);
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    const t = tor();
    const log = [];
    const eins = inDerReihe([b, a], async () => {
      log.push('eins an');
      await t.offen;
      log.push('eins aus');
    });
    const zwei = imPlatz(path.join(wurzel, 'a.mdd'), () => log.push('zwei'));
    const drei = inDerReihe(a, () => log.push('drei'));
    await stehenAn(a, 3);
    expect(log).toEqual(['eins an']);
    t.oeffnen();
    await Promise.all([eins, zwei, drei]);
    expect(log).toEqual(['eins an', 'eins aus', 'zwei', 'drei']);
  });

  it('AK1: Vorgänge auf verschiedene Dateien laufen unabhängig', async () => {
    const t = tor();
    const a = datei('a.md', 'a');
    const eins = inDerReihe(a, () => t.offen);
    await stehenAn(a, 1);
    expect(await inDerReihe(datei('b.md', 'b'), () => 'b frei')).toBe('b frei');
    t.oeffnen();
    await eins;
  });

  it('AK2: ein geteiltes Dokument und seine Teile teilen einen Platz', async () => {
    const t = tor();
    const log = [];
    const kopf = inDerReihe(path.join(wurzel, 'Name.md'), async () => {
      await t.offen;
      log.push('kopf');
    });
    await stehenAn(path.join(wurzel, 'Name.md'), 1);
    const teil = inDerReihe(path.join(wurzel, `Name${TEIL}.md`), () => log.push('teil'));
    await stehenAn(path.join(wurzel, 'Name.md'), 2);
    expect(log).toEqual([]);
    t.oeffnen();
    await Promise.all([kopf, teil]);
    expect(log).toEqual(['kopf', 'teil']);
  });

  it('AK3: Plätze werden in Schlüssel-Ordnung genommen, nicht in Aufruf-Ordnung', async () => {
    const b = datei('b.md', 'b');
    const c = datei('c.md', 'c');
    const t = tor();
    const halter = inDerReihe(b, () => t.offen);
    await stehenAn(b, 1);
    // Aufruf-Ordnung c vor b: Nähme der Weg c zuerst, hielte er c, während er auf b wartet.
    const zweiDateien = inDerReihe([c, b], () => 'beide');
    await stehenAn(b, 2);
    expect(
      await haengt(
        inDerReihe(c, () => 'c frei'),
        500,
      ),
    ).toBe(false);
    t.oeffnen();
    expect(await zweiDateien).toBe('beide');
    await halter;
  });

  it('AK3: zwei Wege über dieselben Dateien in umgekehrter Folge blockieren sich nicht', async () => {
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    const laeufe = [];
    for (let i = 0; i < 20; i += 1) {
      laeufe.push(inDerReihe([a, b], () => ticks(2)));
      laeufe.push(inDerReihe([b, a], () => ticks(2)));
    }
    expect(await haengt(Promise.all(laeufe))).toBe(false);
    expect(_tafelGroesse()).toBe(0);
  });

  it('AK5: ein Fehler erreicht den Aufrufer und gibt den Platz frei', async () => {
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    const fehler = inDerReihe([a, b], () => {
      throw new Error('Absicht');
    });
    const danach = inDerReihe(a, () => 'läuft');
    await expect(fehler).rejects.toThrow('Absicht');
    expect(await danach).toBe('läuft');
    expect(await inDerReihe(b, async () => 'auch b')).toBe('auch b');
    expect(_tafelGroesse()).toBe(0);
  });
});

describe('Wiedereintritt und imPlatz (3a)', () => {
  it('erneutes inDerReihe auf den gehaltenen Schlüssel wirft, statt zu hängen', async () => {
    const a = datei('a.md', 'a');
    const lauf = inDerReihe(a, () => inDerReihe(path.join(wurzel, 'a.mdd'), () => 'nie'));
    await expect(lauf).rejects.toThrow(/wartete auf sich selbst/);
    expect(_tafelGroesse()).toBe(0);
  });

  it('erneutes inDerReihe auf einen weiteren Schlüssel wirft', async () => {
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    await expect(inDerReihe(a, () => inDerReihe(b, () => 'nie'))).rejects.toThrow(
      /umginge die feste Ordnung/,
    );
  });

  it('imPlatz läuft im gehaltenen Platz ohne erneutes Nehmen', async () => {
    const a = datei('a.md', 'a');
    const ergebnis = await inDerReihe(a, () => imPlatz(path.join(wurzel, 'a.mdd'), () => 'drin'));
    expect(ergebnis).toBe('drin');
  });

  it('imPlatz ohne gehaltenen Platz nimmt ihn wie inDerReihe', async () => {
    const a = datei('a.md', 'a');
    const t = tor();
    const log = [];
    const halter = inDerReihe(a, async () => {
      await t.offen;
      log.push('halter');
    });
    await stehenAn(a, 1);
    const begleit = imPlatz(path.join(wurzel, 'a.mdd'), () => log.push('begleit'));
    await stehenAn(a, 2);
    expect(log).toEqual([]);
    t.oeffnen();
    await Promise.all([halter, begleit]);
    expect(log).toEqual(['halter', 'begleit']);
  });

  it('imPlatz nimmt innerhalb eines Platzes keinen weiteren Schlüssel', async () => {
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    await expect(inDerReihe(a, () => imPlatz(b, () => 'nie'))).rejects.toThrow(
      /umginge die feste Ordnung/,
    );
  });

  it('ein Zusammenhang, der die Arbeit überlebt, gilt danach nicht mehr als gehalten', async () => {
    const a = datei('a.md', 'a');
    let spaeter;
    await inDerReihe(a, () => {
      spaeter = new Promise((r) => setTimeout(r, 5)).then(() => inDerReihe(a, () => 'später'));
    });
    expect(await spaeter).toBe('später');
  });
});

describe('Vergleichen und Schreiben (AK4, Plan 4)', () => {
  it('schreibt bei unverändertem Stand, mit der leeren Sperr-Fassung', async () => {
    const a = datei('a.md', 'alt');
    const ergebnis = await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    expect(ergebnis.ok).toBe(true);
    expect(lies(a)).toBe('neu');
  });

  it('AK4: eine eingeschobene Änderung führt zum Zusammenstoß, nichts wird überschrieben', async () => {
    const a = datei('a.md', 'gelesen');
    const ergebnis = await inDerReihe(a, async () => {
      const stand = lies(a);
      fs.writeFileSync(a, 'fremd', 'utf8');
      return ersetzeVerglichen(a, `${stand} und eigenes`, { erwartet: stand });
    });
    expect(ergebnis).toEqual({ ok: false, reason: 'conflict' });
    expect(lies(a)).toBe('fremd');
  });

  it('AK4, Rot-Probe: ohne Vergleich geht die eingeschobene Änderung verloren', async () => {
    const a = datei('a.md', 'gelesen');
    const original = atomicWrite.pruefeVorgefundenenStand;
    atomicWrite.pruefeVorgefundenenStand = async () => ({ ok: true });
    try {
      const ergebnis = await inDerReihe(a, async () => {
        const stand = lies(a);
        fs.writeFileSync(a, 'fremd', 'utf8');
        return ersetzeVerglichen(a, `${stand} und eigenes`, { erwartet: stand });
      });
      expect(ergebnis.ok).toBe(true);
      expect(lies(a)).toBe('gelesen und eigenes');
    } finally {
      atomicWrite.pruefeVorgefundenenStand = original;
    }
  });

  it('wirft außerhalb eines Platzes und im Platz eines anderen Schlüssels', async () => {
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    await expect(ersetzeVerglichen(a, 'x', { erwartet: 'a' })).rejects.toThrow(
      /nur innerhalb eines Platzes/,
    );
    await expect(inDerReihe(b, () => ersetzeVerglichen(a, 'x'))).rejects.toThrow(/nicht gehalten/);
    expect(lies(a)).toBe('a');
  });

  it('4T-002878: vorDemSchreiben läuft nach dem Vergleich, ein ok:false wird zurückgegeben', async () => {
    const a = datei('a.md', 'alt');
    const spur = [];
    const ergebnis = await inDerReihe(a, () =>
      ersetzeVerglichen(a, 'neu', {
        erwartet: 'alt',
        vorDemSchreiben: async () => {
          spur.push(lies(a));
          return { ok: false, reason: 'sicherung', grund: 'defekt' };
        },
      }),
    );
    expect(spur).toEqual(['alt']);
    expect(ergebnis).toEqual({ ok: false, reason: 'sicherung', grund: 'defekt' });
    expect(lies(a)).toBe('alt');
  });

  it('4T-002878: vorDemSchreiben läuft bei abweichendem Stand nicht', async () => {
    const a = datei('a.md', 'fremd');
    let aufgerufen = false;
    const ergebnis = await inDerReihe(a, () =>
      ersetzeVerglichen(a, 'neu', {
        erwartet: 'alt',
        vorDemSchreiben: () => {
          aufgerufen = true;
        },
      }),
    );
    expect(ergebnis).toEqual({ ok: false, reason: 'conflict' });
    expect(aufgerufen).toBe(false);
  });

  it('4T-002878: ein Einschub während vorDemSchreiben führt zum Zusammenstoß', async () => {
    const a = datei('a.md', 'alt');
    const ergebnis = await inDerReihe(a, () =>
      ersetzeVerglichen(a, 'neu', {
        erwartet: 'alt',
        vorDemSchreiben: () => fs.writeFileSync(a, 'fremd', 'utf8'),
      }),
    );
    expect(ergebnis).toEqual({ ok: false, reason: 'conflict' });
    expect(lies(a)).toBe('fremd');
  });

  it('4T-002878: vorDemSchreiben ohne Rückruf ist ein Fehler des Aufrufers', async () => {
    const a = datei('a.md', 'alt');
    await expect(
      inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt', vorDemSchreiben: 1 })),
    ).rejects.toThrow(/kein Rückruf/);
    expect(lies(a)).toBe('alt');
  });

  it('«belegt» ist ein eigener Ausgang, nichts wird geschrieben', async () => {
    const a = datei('a.md', 'alt');
    pruefSperre(['a.md']);
    const ergebnis = await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    expect(ergebnis).toEqual({ ok: false, reason: 'busy' });
    expect(lies(a)).toBe('alt');
  });

  it('die Sperre wird nach Schreiben und nach Zusammenstoß freigegeben', async () => {
    const a = datei('a.md', 'alt');
    const protokoll = pruefSperre();
    await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    await inDerReihe(a, () => ersetzeVerglichen(a, 'x', { erwartet: 'veraltet' }));
    expect(protokoll.genommen).toHaveLength(2);
    expect(protokoll.freigegeben).toEqual(protokoll.genommen);
  });

  it('Teile: ein abweichender Teil verhindert jedes Schreiben (AK4)', async () => {
    const kopf = datei('Name.md', 'k');
    const teil = datei(`Name${TEIL}.md`, 't');
    const protokoll = pruefSperre();
    const ergebnis = await inDerReihe(kopf, async () => {
      fs.writeFileSync(teil, 'fremd', 'utf8');
      return ersetzeTeileVerglichen([
        { pfad: kopf, inhalt: 'k2', erwartet: 'k' },
        { pfad: teil, inhalt: 't2', erwartet: 't' },
      ]);
    });
    expect(ergebnis).toEqual({ ok: false, reason: 'conflict', pfad: teil });
    expect([lies(kopf), lies(teil)]).toEqual(['k', 'fremd']);
    // Eine Sperre je Platz, am Pfad der Kopf-Datei.
    expect(protokoll.genommen.map((p) => pathCompareKey(p))).toEqual([await schluesselFuer(kopf)]);
    expect(protokoll.freigegeben).toEqual(protokoll.genommen);
  });

  it('Teile, Rot-Probe: ohne Vergleich wird die fremde Änderung eines Teils überschrieben', async () => {
    const kopf = datei('Name.md', 'k');
    const teil = datei(`Name${TEIL}.md`, 't');
    const original = atomicWrite.pruefeVorgefundenenStand;
    atomicWrite.pruefeVorgefundenenStand = async () => ({ ok: true });
    try {
      await inDerReihe(kopf, async () => {
        fs.writeFileSync(teil, 'fremd', 'utf8');
        return ersetzeTeileVerglichen([
          { pfad: kopf, inhalt: 'k2', erwartet: 'k' },
          { pfad: teil, inhalt: 't2', erwartet: 't' },
        ]);
      });
      expect(lies(teil)).toBe('t2');
    } finally {
      atomicWrite.pruefeVorgefundenenStand = original;
    }
  });

  it('Teile mit «entfernen»: erst schreiben, dann löschen; bei Abweichung keines von beiden', async () => {
    const kopf = datei('Name.md', 'k');
    const teil = datei(`Name${TEIL}.md`, 't');
    const vereint = [
      { pfad: kopf, inhalt: 'k und t', erwartet: 'k' },
      { pfad: teil, entfernen: true, erwartet: 't' },
    ];
    fs.writeFileSync(teil, 'fremd', 'utf8');
    const abgewiesen = await inDerReihe(kopf, () => ersetzeTeileVerglichen(vereint));
    expect(abgewiesen).toEqual({ ok: false, reason: 'conflict', pfad: teil });
    expect([lies(kopf), lies(teil)]).toEqual(['k', 'fremd']);

    fs.writeFileSync(teil, 't', 'utf8');
    const ergebnis = await inDerReihe(kopf, () => ersetzeTeileVerglichen(vereint));
    expect(ergebnis).toEqual({ ok: true });
    expect(lies(kopf)).toBe('k und t');
    expect(fs.existsSync(teil)).toBe(false);
  });

  it('«belegt» bei Teilen: nichts wird geschrieben', async () => {
    const kopf = datei('Name.md', 'k');
    const teil = datei(`Name${TEIL}.md`, 't');
    pruefSperre(['Name.md']);
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeTeileVerglichen([
        { pfad: kopf, inhalt: 'k2', erwartet: 'k' },
        { pfad: teil, inhalt: 't2', erwartet: 't' },
      ]),
    );
    expect(ergebnis).toEqual({ ok: false, reason: 'busy' });
    expect([lies(kopf), lies(teil)]).toEqual(['k', 't']);
  });

  it('Sperr-Aufruf für mehrere Dateien: Schlüssel-Ordnung, bei «belegt» alle frei', async () => {
    const a = datei('a.md', 'a');
    const b = datei('b.md', 'b');
    const c = datei('c.md', 'c');
    const protokoll = pruefSperre(['c.md']);
    const ergebnis = await inDerReihe([a, b, c], () => nimmSperrenImPlatz([c, b, a]));
    expect(ergebnis).toEqual({ ok: false, reason: 'busy' });
    expect(protokoll.genommen.map((p) => path.basename(p))).toEqual(['a.md', 'b.md']);
    expect(protokoll.freigegeben.map((p) => path.basename(p)).sort()).toEqual(['a.md', 'b.md']);

    const frei = pruefSperre();
    const gewaehrt = await inDerReihe([a, b], () => nimmSperrenImPlatz([b, a]));
    expect(gewaehrt.ok).toBe(true);
    gewaehrt.freigeben();
    gewaehrt.freigeben();
    expect(frei.freigegeben.map((p) => path.basename(p))).toEqual(['b.md', 'a.md']);
  });

  // 4T-002946: Die Begleitdatei teilt Platz und Sperr-Datei ihres Dokuments.
  it('gehaltene Sperre: Begleitdatei in vorDemSchreiben nimmt sie nicht erneut', async () => {
    const md = datei('Notiz.md', 'alt');
    const mdd = datei('Notiz.mdd', '{}');
    const gehalten = new Set();
    const protokoll = { genommen: [], freigegeben: [] };
    // Nicht wiedereintrittsfähig wie die echte Sperre: belegt, solange gehalten.
    setzeSperrFassung({
      nimmSperren: async ([p]) => {
        if (gehalten.has(p)) return { ok: false, reason: 'busy' };
        gehalten.add(p);
        protokoll.genommen.push(path.basename(p));
        return {
          ok: true,
          freigeben: () => {
            gehalten.delete(p);
            protokoll.freigegeben.push(path.basename(p));
          },
        };
      },
    });
    let begleit;
    const r = await inDerReihe(md, () =>
      ersetzeVerglichen(md, 'neu', {
        erwartet: 'alt',
        vorDemSchreiben: async () => {
          begleit = await imPlatz(mdd, () => ersetzeVerglichen(mdd, '{"a":1}', { erwartet: '{}' }));
          // Nach dem inneren Schreiben ist die Sperre des Dokuments noch gehalten.
          expect(gehalten.size).toBe(1);
        },
      }),
    );
    expect(begleit.ok).toBe(true);
    expect(r.ok).toBe(true);
    expect(fs.readFileSync(md, 'utf8')).toBe('neu');
    expect(fs.readFileSync(mdd, 'utf8')).toBe('{"a":1}');
    expect(protokoll.genommen).toEqual(['Notiz.md']);
    expect(protokoll.freigegeben).toEqual(['Notiz.md']);
    expect(gehalten.size).toBe(0);
  });

  it('gehaltene Sperre: zwei gleichzeitige Zweige, frei erst mit dem letzten', async () => {
    const md = datei('Notiz.md', 'alt');
    const mdd = datei('Notiz.mdd', '{}');
    let gehalten = 0;
    const protokoll = { genommen: 0, freigegeben: 0, ohneSperre: [] };
    // Nicht wiedereintrittsfähig wie die echte Sperre; das Nehmen dauert, damit
    // der zweite Zweig kommt, während der erste noch wartet.
    setzeSperrFassung({
      nimmSperren: async () => {
        if (gehalten > 0) return { ok: false, reason: 'busy' };
        gehalten += 1;
        protokoll.genommen += 1;
        await new Promise((r) => setTimeout(r, 5));
        return {
          ok: true,
          freigeben: () => {
            gehalten -= 1;
            protokoll.freigegeben += 1;
          },
        };
      },
    });
    const merke = (name) => () => {
      if (gehalten === 0) protokoll.ohneSperre.push(name);
    };
    const [r1, r2] = await inDerReihe(md, () =>
      Promise.all([
        ersetzeVerglichen(md, 'neu', { erwartet: 'alt', vorDemSchreiben: merke('md') }),
        (async () => {
          await new Promise((r) => setTimeout(r, 1));
          return imPlatz(mdd, () =>
            ersetzeVerglichen(mdd, '{"a":1}', {
              erwartet: '{}',
              vorDemSchreiben: async () => {
                await new Promise((r) => setTimeout(r, 20));
                merke('mdd')();
              },
            }),
          );
        })(),
      ]),
    );
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(protokoll.ohneSperre).toEqual([]);
    expect(protokoll.genommen).toBe(1);
    expect(protokoll.freigegeben).toBe(1);
    expect(gehalten).toBe(0);
  });

  // Zwei gleichzeitige Zweige warten auf dasselbe Nehmen, das scheitert;
  // danach fragt ein neues Schreiben derselben Arbeit die Fassung erneut.
  async function zweiZweigeScheitern(antwort) {
    const md = datei('Notiz.md', 'alt');
    const mdd = datei('Notiz.mdd', '{}');
    let gefragt = 0;
    let scheitern = true;
    setzeSperrFassung({
      nimmSperren: async () => {
        gefragt += 1;
        await new Promise((r) => setTimeout(r, 5));
        if (scheitern) return antwort();
        return { ok: true, freigeben: () => {} };
      },
    });
    const ergebnisse = await inDerReihe(md, async () => {
      const beide = await Promise.allSettled([
        ersetzeVerglichen(md, 'neu', { erwartet: 'alt' }),
        (async () => {
          await new Promise((r) => setTimeout(r, 1));
          return imPlatz(mdd, () => ersetzeVerglichen(mdd, '{"a":1}', { erwartet: '{}' }));
        })(),
      ]);
      const gefragtNachZweien = gefragt;
      scheitern = false;
      const danach = await ersetzeVerglichen(md, 'neu', { erwartet: 'alt' });
      return { beide, gefragtNachZweien, danach };
    });
    return { ...ergebnisse, gefragt, md, mdd };
  }

  it('gehaltene Sperre: «belegt», während ein zweiter Zweig wartet; beide bekommen es, danach neu gefragt', async () => {
    const r = await zweiZweigeScheitern(() => ({ ok: false, reason: 'busy' }));
    expect(r.beide.map((b) => b.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(r.beide.map((b) => b.value.reason)).toEqual(['busy', 'busy']);
    expect(r.gefragtNachZweien).toBe(1);
    expect(r.danach.ok).toBe(true);
    expect(r.gefragt).toBe(2);
    expect(fs.readFileSync(r.md, 'utf8')).toBe('neu');
    expect(fs.readFileSync(r.mdd, 'utf8')).toBe('{}');
  });

  it('gehaltene Sperre: die Fassung wirft, während ein zweiter Zweig wartet; beide scheitern, danach neu gefragt', async () => {
    const r = await zweiZweigeScheitern(() => {
      throw new Error('Sperre kaputt');
    });
    expect(r.beide.map((b) => b.status)).toEqual(['rejected', 'rejected']);
    expect(r.beide.map((b) => b.reason.message)).toEqual(['Sperre kaputt', 'Sperre kaputt']);
    expect(r.gefragtNachZweien).toBe(1);
    expect(r.danach.ok).toBe(true);
    expect(r.gefragt).toBe(2);
    expect(fs.readFileSync(r.mdd, 'utf8')).toBe('{}');
  });

  it('gehaltene Sperre gilt nur in ihrer Arbeit; danach wird sie neu genommen', async () => {
    const md = datei('Notiz.md', 'alt');
    const protokoll = pruefSperre();
    await inDerReihe(md, () => ersetzeVerglichen(md, 'eins', { erwartet: 'alt' }));
    await inDerReihe(md, async () => {
      await ersetzeVerglichen(md, 'zwei', { erwartet: 'eins' });
      await ersetzeVerglichen(md, 'drei', { erwartet: 'zwei' });
    });
    expect(protokoll.genommen.map((p) => path.basename(p))).toEqual([
      'Notiz.md',
      'Notiz.md',
      'Notiz.md',
    ]);
    expect(protokoll.freigegeben).toHaveLength(3);
  });

  it('der Sperr-Aufruf wirft außerhalb eines Platzes', async () => {
    await expect(nimmSperrenImPlatz(datei('a.md', 'a'))).rejects.toThrow(/nur innerhalb/);
  });
});

describe('Einhänge-Stelle des Definitions-Schutzes (Plan 5)', () => {
  it('ein abweisendes Urteil verhindert das Schreiben und kommt zurück', async () => {
    const a = datei('a.md', 'alt');
    const fragen = [];
    const urteil = { abgewiesen: true, code: 'defineNichtErlaubt' };
    setzeDefinitionsPruefung((frage) => {
      fragen.push(frage);
      return urteil;
    });
    const protokoll = pruefSperre();
    const ergebnis = await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    expect(ergebnis).toEqual({ ok: false, reason: 'definitionAbgewiesen', urteil });
    expect(lies(a)).toBe('alt');
    // 4T-002906: Die Frage hat die Form des Schutzes, mit dem vorgefundenen Stand.
    expect(fragen).toEqual([{ pfad: a, alterText: 'alt', neuerText: 'neu' }]);
    expect(protokoll.freigegeben).toHaveLength(1);
  });

  it('ein Teil mit abweisendem Urteil verhindert das Schreiben aller Teile', async () => {
    const kopf = datei('Name.md', 'k');
    const teil = datei(`Name${TEIL}.md`, 't');
    setzeDefinitionsPruefung(({ pfad }) => ({ abgewiesen: pfad === teil }));
    const ergebnis = await inDerReihe(kopf, () =>
      ersetzeTeileVerglichen([
        { pfad: kopf, inhalt: 'k2', erwartet: 'k' },
        { pfad: teil, inhalt: 't2', erwartet: 't' },
      ]),
    );
    expect(ergebnis.reason).toBe('definitionAbgewiesen');
    expect([lies(kopf), lies(teil)]).toEqual(['k', 't']);
  });

  it('reicht die Bereichs-Wurzel des Fensters an die Prüfung weiter (4T-002878)', async () => {
    const a = datei('a.md', 'alt');
    const kopf = datei('Name.md', 'k');
    const fragen = [];
    setzeDefinitionsPruefung((frage) => {
      fragen.push(frage);
      return { abgewiesen: false };
    });
    await inDerReihe(a, () =>
      ersetzeVerglichen(a, 'neu', { erwartet: 'alt', bereichsWurzel: 'W:/aussen' }),
    );
    await inDerReihe(kopf, () =>
      ersetzeTeileVerglichen([{ pfad: kopf, inhalt: 'k2', erwartet: 'k' }], {
        bereichsWurzel: 'W:/aussen',
      }),
    );
    await inDerReihe(a, () => ersetzeVerglichen(a, 'neu2', { erwartet: 'neu' }));
    expect(fragen.map((f) => f.bereichsWurzel)).toEqual(['W:/aussen', 'W:/aussen', undefined]);
    expect('bereichsWurzel' in fragen[2]).toBe(false);
    await expect(ersetzeVerglichen(a, 'x', { bereichsWurzel: 7 })).rejects.toThrow(TypeError);
  });

  it('ein zulassendes Urteil lässt schreiben', async () => {
    const a = datei('a.md', 'alt');
    setzeDefinitionsPruefung(async () => ({ abgewiesen: false }));
    const ergebnis = await inDerReihe(a, () => ersetzeVerglichen(a, 'neu', { erwartet: 'alt' }));
    expect(ergebnis.ok).toBe(true);
    expect(lies(a)).toBe('neu');
  });
});

describe('Erneuter Versuch der mechanischen Wege (Plan 6)', () => {
  it('nach dem dritten Zusammenstoß kommt «collision»', async () => {
    let gelesen = 0;
    const ergebnis = await mitErneutemVersuch({
      lesen: () => (gelesen += 1),
      planen: (stand) => `plan ${stand}`,
      schreiben: () => ({ ok: false, reason: 'conflict' }),
    });
    expect(ergebnis).toEqual({ ok: false, reason: 'collision' });
    expect(gelesen).toBe(3);
  });

  it('liest und plant nach einem Zusammenstoß neu und schreibt dann', async () => {
    const a = datei('a.md', 'eins');
    let eingeschoben = false;
    const ergebnis = await inDerReihe(a, () =>
      mitErneutemVersuch({
        lesen: () => lies(a),
        planen: (stand) => `${stand}+`,
        schreiben: (plan, stand) => {
          if (!eingeschoben) {
            eingeschoben = true;
            fs.writeFileSync(a, 'zwei', 'utf8');
          }
          return ersetzeVerglichen(a, plan, { erwartet: stand });
        },
      }),
    );
    expect(ergebnis.ok).toBe(true);
    expect(lies(a)).toBe('zwei+');
  });

  it('eine Abweisung des Definitions-Schutzes und «belegt» lösen keinen Versuch aus', async () => {
    for (const antwort of [
      { ok: false, reason: 'definitionAbgewiesen', urteil: { abgewiesen: true } },
      { ok: false, reason: 'busy' },
    ]) {
      let geschrieben = 0;
      const ergebnis = await mitErneutemVersuch({
        lesen: () => 'stand',
        planen: () => 'plan',
        schreiben: () => {
          geschrieben += 1;
          return antwort;
        },
      });
      expect(ergebnis).toBe(antwort);
      expect(geschrieben).toBe(1);
    }
  });

  it('ein nicht anwendbarer Plan endet ohne Schreiben', async () => {
    const nichtAnwendbar = { ok: false, error: 'nicht mehr da' };
    let geschrieben = 0;
    const ergebnis = await mitErneutemVersuch({
      lesen: () => 'stand',
      planen: () => nichtAnwendbar,
      schreiben: () => {
        geschrieben += 1;
      },
    });
    expect(ergebnis).toBe(nichtAnwendbar);
    expect(geschrieben).toBe(0);
  });
});

describe('Sätze für den Anwender (Plan 4 und 6)', () => {
  it('«belegt» und «collision» haben je einen Satz in allen fünf Sprachen', () => {
    const fragmente = path.join(__dirname, '..', '..', 'src', 'i18n', 'fragments');
    for (const code of ['de', 'en', 'fr', 'es', 'it']) {
      const texte = JSON.parse(
        fs.readFileSync(path.join(fragmente, code, 'document.json'), 'utf8'),
      );
      for (const schluessel of Object.values(MELDUNGS_SCHLUESSEL)) {
        expect(typeof texte[schluessel], `${code}: ${schluessel}`).toBe('string');
        expect(texte[schluessel].length).toBeGreaterThan(20);
      }
    }
    const de = JSON.parse(fs.readFileSync(path.join(fragmente, 'de', 'document.json'), 'utf8'));
    expect(de[MELDUNGS_SCHLUESSEL.collision]).toBe(
      'Nicht geschrieben: Die Datei wurde mehrmals hintereinander auf anderem Weg geändert. ' +
        'Nichts ist überschrieben, bitte erneut versuchen.',
    );
  });
});
