// 4T-002946 (Weg W19): Der gemeinsame Schreiber der Begleitdatei eines
// Dokuments (src/main/documents/begleitdatei-schreiber.js) schreibt im Platz
// der Begleitdatei, vergleicht vor dem Schreiben und versucht es am frischen
// Stand erneut. Die Fälle:
//   - eine zwischen Lesen und Schreiben eingeschobene Änderung: beide stehen
//     danach in der Datei;
//   - dreimal eingeschoben: `collision`, die eingeschobene Änderung bleibt;
//   - «belegt» der kurzen Schreib-Sperre: `busy`, nichts geschrieben;
//   - `recordMddOnSave` mit verworfenem Versuch nach einem gelungenen
//     Speichern: die offene Paket-Klammer im Speicher bleibt dieselbe;
//   - der Weg läuft im schon gehaltenen Platz des Dokuments, ohne zu werfen;
//   - eine fehlende Datei, die zwischen Lesen und Schreiben fremd entsteht:
//     beide Änderungen stehen danach darin;
//   - ein Dokument mit anderer Endung (`Doku.txt`) bekommt `Doku.mdd`, ohne
//     gehaltenen Platz und ohne zu werfen, und ebenso, wenn sein Halter den
//     Platz der Begleitdatei über `mitBegleitdatei` mitnennt; dazu der Helfer
//     selbst und die Gegenprobe ohne ihn;
//   - Abweisung durch den Schutz der Definition und ein Lesefehler, der kein
//     «fehlt» ist: je mit Code, nichts geschrieben;
//   - dazu: ohne Anlegen entsteht keine Datei, eine defekte wird nie
//     überschrieben, Notiz und Block-Daten behalten ihre Fehlerform;
//   - der Kanal `note:write`: `collision` ohne Rundruf, eine defekte Datei
//     setzt genau einmal aus, ein gelungenes Schreiben ruft genau einmal aus.
//
// **Einschub** über die Änderung selbst: Sie läuft zwischen Lesen und
// Schreiben, und nur die Prüfung lässt sie dort fremd schreiben.
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fspR = require('node:fs/promises');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const mddStore = require('../../src/main/documents/mdd-store.js');
const {
  aendereBegleitdatei,
  alsFehlerAntwort,
} = require('../../src/main/documents/begleitdatei-schreiber.js');
const { createMddHistory } = require('../../src/main/documents/mdd-history.js');
const { createBlockData } = require('../../src/main/documents/block-data.js');
const { registerHistoryIpc } = require('../../src/main/ipc/history.js');

const tmpDirs = [];

afterEach(async () => {
  vi.restoreAllMocks();
  try {
    await vi.waitFor(() => expect(reihe._tafelGroesse()).toBe(0), { timeout: 2000, interval: 5 });
  } finally {
    reihe._ruecksetzenFuerPruefungen();
  }
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function ordner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-begleitdatei-'));
  tmpDirs.push(dir);
  return dir;
}

const lies = (p) => fs.readFileSync(p, 'utf8');
const behaelter = (p) => mddStore.parseContainer(lies(p)).container;

// Ein Dokument samt Begleitdatei mit einer Notiz.
function dokument(notiz = 'eigene Notiz') {
  const dir = ordner();
  const doc = path.join(dir, 'Doku.md');
  fs.writeFileSync(doc, '# Doku\n', 'utf8');
  const mdd = path.join(dir, 'Doku.mdd');
  const c = mddStore.emptyContainer();
  if (notiz !== null) mddStore.setNote(c, notiz, Date.parse('2026-11-01T10:00:00Z'));
  fs.writeFileSync(mdd, mddStore.serializeContainer(c), 'utf8');
  return { dir, doc, mdd };
}

// Schreibt eine fremde Änderung in die Begleitdatei: einen Block-Eintrag am
// Anker `anker`, auf dem Stand, der gerade auf der Platte liegt.
function fremdeAenderung(mdd, anker) {
  const c = behaelter(mdd);
  mddStore.setBlockData(c, anker, { von: 'fremd' }, Date.parse('2026-11-02T10:00:00Z'));
  fs.writeFileSync(mdd, mddStore.serializeContainer(c), 'utf8');
}

describe('Begleitdatei: gemeinsamer Schreiber (4T-002946, Weg W19)', () => {
  it('nimmt eine zwischen Lesen und Schreiben eingeschobene Änderung auf; beide stehen in der Datei', async () => {
    const { doc, mdd } = dokument();
    let versuche = 0;
    const ausgang = await aendereBegleitdatei(doc, {
      aendere: (c) => {
        versuche += 1;
        if (versuche === 1) fremdeAenderung(mdd, 'fremd-1');
        mddStore.setNote(c, 'neue Notiz', Date.parse('2026-11-03T10:00:00Z'));
      },
    });
    expect(ausgang).toMatchObject({ ok: true, geschrieben: true });
    expect(versuche).toBe(2);
    const c = behaelter(mdd);
    expect(mddStore.getNote(c).text).toBe('neue Notiz');
    expect(Object.keys(mddStore.getAllBlockData(c))).toEqual(['fremd-1']);
  });

  it('meldet nach drei Einschüben collision und lässt die eingeschobene Änderung stehen', async () => {
    const { doc, mdd } = dokument();
    let versuche = 0;
    const ausgang = await aendereBegleitdatei(doc, {
      aendere: (c) => {
        versuche += 1;
        fremdeAenderung(mdd, `fremd-${versuche}`);
        mddStore.setNote(c, 'neue Notiz', Date.parse('2026-11-03T10:00:00Z'));
      },
    });
    expect(ausgang).toEqual({ ok: false, reason: 'collision' });
    expect(versuche).toBe(3);
    const c = behaelter(mdd);
    expect(mddStore.getNote(c).text).toBe('eigene Notiz');
    expect(Object.keys(mddStore.getAllBlockData(c)).sort()).toEqual([
      'fremd-1',
      'fremd-2',
      'fremd-3',
    ]);
    expect(alsFehlerAntwort(ausgang)).toEqual({
      ok: false,
      error: 'collision',
      code: 'collision',
    });
  });

  it('meldet bei belegter Schreib-Sperre busy und schreibt nichts', async () => {
    const { doc, mdd } = dokument();
    const vorher = lies(mdd);
    reihe.setzeSperrFassung({ nimmSperren: async () => ({ ok: false, reason: 'busy' }) });
    let versuche = 0;
    const ausgang = await aendereBegleitdatei(doc, {
      aendere: (c) => {
        versuche += 1;
        mddStore.setNote(c, 'neue Notiz', Date.parse('2026-11-03T10:00:00Z'));
      },
    });
    expect(ausgang).toEqual({ ok: false, reason: 'busy' });
    expect(versuche).toBe(1);
    expect(lies(mdd)).toBe(vorher);
    expect(alsFehlerAntwort(ausgang)).toEqual({ ok: false, error: 'busy', code: 'busy' });
  });

  it('recordMddOnSave: ein verworfener Versuch lässt die offene Paket-Klammer im Speicher unverändert', async () => {
    const { doc, mdd } = dokument();
    const historie = createMddHistory({
      getStore: () => ({ get: () => undefined }),
      areaOfWindow: () => null,
      readAreaHistoryDefault: async () => undefined,
    });
    const key = historie.mddKeyOf(doc);
    // Erst ein gelungenes Speichern: Danach steht eine offene Klammer im
    // Speicher, die ein verworfener Versuch nicht berühren darf.
    const gut = await historie.recordMddOnSave(null, doc, '# Doku\n', '# Doku\n\nNeu\n');
    expect(gut).toEqual({ ok: true });
    const vorher = historie.mddOpenPackets.get(key);
    expect(vorher).toBeTruthy();
    const paketeVorher = behaelter(mdd).history.packets.length;
    expect(paketeVorher).toBeGreaterThan(0);

    // Jeder Versuch trifft auf einen Einschub: Alle drei werden verworfen.
    const echt = mddStore.recordSave;
    let einschuebe = 0;
    vi.spyOn(mddStore, 'recordSave').mockImplementation((c, opts) => {
      einschuebe += 1;
      fremdeAenderung(mdd, `fremd-${einschuebe}`);
      return echt(c, opts);
    });
    const ergebnis = await historie.recordMddOnSave(
      null,
      doc,
      '# Doku\n\nNeu\n',
      '# Doku\n\nNeu\nMehr\n',
    );
    expect(ergebnis).toEqual({ ok: false, grund: 'collision' });
    expect(einschuebe).toBe(3);
    expect(historie.mddOpenPackets.get(key)).toBe(vorher);
    // Vorübergehend: Die Protokollierung wird nicht ausgesetzt.
    expect(historie.mddSuspendedPaths.has(key)).toBe(false);
    expect(behaelter(mdd).history.packets).toHaveLength(paketeVorher);
  });

  it('läuft im schon gehaltenen Platz des Dokuments, ohne zu werfen; ein fremder Platz wirft', async () => {
    const { dir, doc, mdd } = dokument();
    const ausgang = await reihe.inDerReihe([doc], async () =>
      aendereBegleitdatei(doc, {
        aendere: (c) => {
          mddStore.setNote(c, 'im Platz', Date.parse('2026-11-03T10:00:00Z'));
        },
      }),
    );
    expect(ausgang).toMatchObject({ ok: true, geschrieben: true });
    expect(mddStore.getNote(behaelter(mdd)).text).toBe('im Platz');

    const anderes = path.join(dir, 'Anderes.md');
    await expect(
      reihe.inDerReihe([anderes], () => aendereBegleitdatei(doc, { aendere: () => {} })),
    ).rejects.toThrow(/imPlatz/);
  });

  it('wirft, wenn aendere eine Zusage liefert, und schreibt nichts', async () => {
    const { doc, mdd } = dokument();
    const vorher = lies(mdd);
    await expect(
      aendereBegleitdatei(doc, {
        aendere: async (c) => {
          mddStore.setNote(c, 'zu spät', Date.parse('2026-11-03T10:00:00Z'));
        },
      }),
    ).rejects.toThrow(/Zusage/);
    expect(lies(mdd)).toBe(vorher);
  });

  it('legt ohne Anlegen keine Datei an und überschreibt eine defekte nie', async () => {
    const dir = ordner();
    const doc = path.join(dir, 'Neu.md');
    fs.writeFileSync(doc, '# Neu\n', 'utf8');
    const ohne = await aendereBegleitdatei(doc, { anlegen: false, aendere: () => {} });
    expect(ohne).toEqual({ ok: false, reason: 'fehlt' });
    expect(fs.existsSync(path.join(dir, 'Neu.mdd'))).toBe(false);

    // Mit Anlegen entsteht sie, verglichen gegen den leeren Text.
    const mit = await aendereBegleitdatei(doc, {
      aendere: (c) => {
        mddStore.setNote(c, 'erste', Date.parse('2026-11-03T10:00:00Z'));
      },
    });
    expect(mit).toMatchObject({ ok: true, geschrieben: true });
    expect(mddStore.getNote(behaelter(path.join(dir, 'Neu.mdd'))).text).toBe('erste');

    const mdd = path.join(dir, 'Neu.mdd');
    fs.writeFileSync(mdd, '{ kaputt', 'utf8');
    const defekt = await aendereBegleitdatei(doc, { aendere: () => {} });
    expect(defekt).toMatchObject({ ok: false, reason: 'defekt' });
    expect(lies(mdd)).toBe('{ kaputt');
  });

  it('fehlt die Datei und wird sie zwischen Lesen und Schreiben fremd angelegt, stehen beide Änderungen darin', async () => {
    const dir = ordner();
    const doc = path.join(dir, 'Neu.md');
    fs.writeFileSync(doc, '# Neu\n', 'utf8');
    const mdd = path.join(dir, 'Neu.mdd');
    let versuche = 0;
    const ausgang = await aendereBegleitdatei(doc, {
      aendere: (c) => {
        versuche += 1;
        if (versuche === 1) {
          // Fremd angelegt, mit Inhalt: Der Vergleich gegen den leeren Text
          // muss das als Zusammenstoß erkennen.
          fs.writeFileSync(mdd, mddStore.serializeContainer(mddStore.emptyContainer()), 'utf8');
          fremdeAenderung(mdd, 'fremd-1');
        }
        mddStore.setNote(c, 'eigene', Date.parse('2026-11-03T10:00:00Z'));
      },
    });
    expect(ausgang).toMatchObject({ ok: true, geschrieben: true });
    expect(versuche).toBe(2);
    const c = behaelter(mdd);
    expect(mddStore.getNote(c).text).toBe('eigene');
    expect(Object.keys(mddStore.getAllBlockData(c))).toEqual(['fremd-1']);
  });

  it('ein Dokument mit anderer Endung bekommt seine Begleitdatei, ohne zu werfen', async () => {
    const dir = ordner();
    const doc = path.join(dir, 'Doku.txt');
    fs.writeFileSync(doc, 'Text\n', 'utf8');
    const ausgang = await aendereBegleitdatei(doc, {
      aendere: (c) => {
        mddStore.setNote(c, 'zur Textdatei', Date.parse('2026-11-03T10:00:00Z'));
      },
    });
    expect(ausgang).toMatchObject({ ok: true, geschrieben: true });
    expect(mddStore.getNote(behaelter(path.join(dir, 'Doku.mdd'))).text).toBe('zur Textdatei');
  });

  it('hält ein Halter das Nicht-Markdown-Dokument samt Platz der Begleitdatei, gelingt das Schreiben', async () => {
    // Zweitblick Runde 3: Speichern, Abhaken und Workflow-Lauf halten den Platz
    // von `Doku.txt`; ohne den mitgenannten Platz von `Doku.mdd` würfe der
    // Schreiber, und die Historie würde ausgesetzt.
    const dir = ordner();
    const doc = path.join(dir, 'Doku.txt');
    fs.writeFileSync(doc, 'Text\n', 'utf8');
    const ausgang = await reihe.inDerReihe(reihe.mitBegleitdatei(doc), () =>
      aendereBegleitdatei(doc, {
        aendere: (c) => {
          mddStore.setNote(c, 'im Platz der Textdatei', Date.parse('2026-11-03T10:00:00Z'));
        },
      }),
    );
    expect(ausgang).toMatchObject({ ok: true, geschrieben: true });
    expect(mddStore.getNote(behaelter(path.join(dir, 'Doku.mdd'))).text).toBe(
      'im Platz der Textdatei',
    );
    await expect(
      reihe.inDerReihe([doc], () => aendereBegleitdatei(doc, { aendere: () => {} })),
    ).rejects.toThrow(/imPlatz/);
  });

  it('weist der Schutz der Definition ab, kommt das Urteil zurück und nichts wird geschrieben', async () => {
    const { doc, mdd } = dokument();
    const vorher = lies(mdd);
    reihe.setzeDefinitionsPruefung(async () => ({ abgewiesen: true, code: 'x' }));
    let versuche = 0;
    const ausgang = await aendereBegleitdatei(doc, {
      aendere: (c) => {
        versuche += 1;
        mddStore.setNote(c, 'neue Notiz', Date.parse('2026-11-03T10:00:00Z'));
      },
    });
    expect(ausgang).toEqual({
      ok: false,
      reason: 'definitionAbgewiesen',
      urteil: { abgewiesen: true, code: 'x' },
    });
    // Eine Abweisung ist kein Zusammenstoß: kein zweiter Versuch.
    expect(versuche).toBe(1);
    expect(lies(mdd)).toBe(vorher);
    expect(alsFehlerAntwort(ausgang)).toEqual({
      ok: false,
      error: 'definitionAbgewiesen',
      code: 'x',
    });
    // Ohne Code im Urteil der Rückfall.
    expect(
      alsFehlerAntwort({ ok: false, reason: 'definitionAbgewiesen', urteil: { abgewiesen: true } }),
    ).toEqual({ ok: false, error: 'definitionAbgewiesen', code: 'defineNichtErlaubt' });
  });

  it('ein Lesefehler, der kein «fehlt» ist, kommt als lesefehler mit Code; nichts wird geschrieben', async () => {
    const { doc, mdd } = dokument();
    const vorher = lies(mdd);
    const echtesLesen = fspR.readFile;
    vi.spyOn(fspR, 'readFile').mockImplementation(async (p, ...rest) => {
      if (path.resolve(String(p)) === path.resolve(mdd)) {
        const fehler = new Error('EACCES: Lesen verweigert');
        fehler.code = 'EACCES';
        throw fehler;
      }
      return echtesLesen(p, ...rest);
    });
    let versuche = 0;
    const ausgang = await aendereBegleitdatei(doc, {
      aendere: () => {
        versuche += 1;
      },
    });
    expect(ausgang).toEqual({
      ok: false,
      reason: 'lesefehler',
      code: 'EACCES',
      error: 'EACCES: Lesen verweigert',
    });
    expect(versuche).toBe(0);
    expect(lies(mdd)).toBe(vorher);
  });

  it('Block-Daten: defekte Begleitdatei setzt aus, ein Zusammenstoß behält die Fehlerform', async () => {
    const { doc, mdd } = dokument();
    const ausgesetzt = new Set();
    const meldungen = [];
    const rundrufe = [];
    const { writeBlockDataMutation } = createBlockData({
      senderWindow: () => null,
      mddSuspendedPaths: ausgesetzt,
      mddKeyOf: (p) => path.resolve(p).toLowerCase(),
      notifyMddDefect: (_o, p, d) => meldungen.push([p, d]),
      broadcast: (kanal, daten) => rundrufe.push([kanal, daten]),
    });
    let versuche = 0;
    const kollidiert = await writeBlockDataMutation(null, doc, (c) => {
      versuche += 1;
      fremdeAenderung(mdd, `fremd-${versuche}`);
      mddStore.setBlockData(c, 'eigen', { a: 1 }, Date.parse('2026-11-03T10:00:00Z'));
    });
    expect(kollidiert).toEqual({ ok: false, error: 'collision', code: 'collision' });
    expect(rundrufe).toEqual([]);
    expect(ausgesetzt.size).toBe(0);

    fs.writeFileSync(mdd, '{ kaputt', 'utf8');
    const defekt = await writeBlockDataMutation(null, doc, () => {});
    expect(defekt.ok).toBe(false);
    // 4T-003135: Der Grund steht als Kennung in der Antwort.
    expect(defekt.code).toBe('defekt');
    expect(ausgesetzt.size).toBe(1);
    expect(meldungen).toHaveLength(1);
    expect(lies(mdd)).toBe('{ kaputt');
    expect(rundrufe).toEqual([]);
  });
});

// --- note:write, der Kanal der Notiz --------------------------------------------------------

describe('Platz der Begleitdatei (4T-002946, Zweitblick Runde 3)', () => {
  // Ein Dokument mit anderer Endung als Markdown (über «Alle Dateien»
  // geöffnet) hat einen anderen Platz als seine Begleitdatei. Wer es hält,
  // nennt den Platz der Begleitdatei mit.
  it('mitBegleitdatei nennt zu jedem Pfad den der Begleitdatei mit', () => {
    const dir = ordner();
    const txt = path.join(dir, 'Doku.txt');
    expect(reihe.mitBegleitdatei(txt)).toEqual([txt, path.join(dir, 'Doku.mdd')]);
    const md = path.join(dir, 'a.md');
    expect(reihe.mitBegleitdatei([txt, md])).toEqual([
      txt,
      md,
      path.join(dir, 'Doku.mdd'),
      path.join(dir, 'a.mdd'),
    ]);
  });

  it('wer ein Nicht-Markdown-Dokument samt Begleitdatei hält, schreibt sie verglichen', async () => {
    const dir = ordner();
    const txt = path.join(dir, 'Doku.txt');
    fs.writeFileSync(txt, 'Text', 'utf8');
    const mdd = path.join(dir, 'Doku.mdd');
    const ausgang = await reihe.inDerReihe(reihe.mitBegleitdatei(txt), () =>
      reihe.imPlatz(mdd, () => reihe.ersetzeVerglichen(mdd, 'neu', { erwartet: '' })),
    );
    expect(ausgang).toMatchObject({ ok: true });
    expect(lies(mdd)).toBe('neu');
  });

  it('Gegenprobe: ohne den Platz der Begleitdatei wirft imPlatz', async () => {
    const dir = ordner();
    const txt = path.join(dir, 'Doku.txt');
    fs.writeFileSync(txt, 'Text', 'utf8');
    const mdd = path.join(dir, 'Doku.mdd');
    await expect(reihe.inDerReihe(txt, () => reihe.imPlatz(mdd, () => 'nie'))).rejects.toThrow(
      /umginge die feste Ordnung/,
    );
    expect(fs.existsSync(mdd)).toBe(false);
  });
});

describe('Notiz über den Kanal note:write (4T-002946, Weg W19)', () => {
  // Aufbau nach `kanal()` in bereichs-einstellungen-schreiber.test.js; der
  // Kanal braucht hier nur Absender, Aussetzen, Meldung und Rundruf.
  function kanal() {
    const ausgesetzt = new Set();
    const meldungen = [];
    const rundrufe = [];
    const kanaele = new Map();
    registerHistoryIpc((name, fn) => kanaele.set(name, fn), {
      senderWindow: () => null,
      areaOfWindow: () => null,
      mddStore,
      mddSuspendedPaths: ausgesetzt,
      mddPathFor: (p) => p.replace(/\.md$/, '.mdd'),
      mddKeyOf: (p) => path.resolve(p).toLowerCase(),
      resolveHistoryFor: async () => ({ effective: false }),
      readPreviousTextFor: async () => '',
      notifyMddDefect: (_o, p, d) => meldungen.push([p, d]),
      readAreaHistoryDefault: async () => undefined,
      aendereBereichsEinstellungen: async () => ({ ok: true }),
      writeBlockDataMutation: async () => ({ ok: true }),
      broadcast: (name, daten) => rundrufe.push([name, daten]),
    });
    return { schreibe: kanaele.get('note:write'), ausgesetzt, meldungen, rundrufe };
  }

  it('dreimal eingeschoben: collision mit Code und kein Rundruf', async () => {
    const { doc, mdd } = dokument();
    const { schreibe, ausgesetzt, rundrufe } = kanal();
    const echt = mddStore.setNote;
    let einschuebe = 0;
    vi.spyOn(mddStore, 'setNote').mockImplementation((c, text, ts) => {
      einschuebe += 1;
      fremdeAenderung(mdd, `fremd-${einschuebe}`);
      return echt(c, text, ts);
    });
    const antwort = await schreibe({}, doc, 'neue Notiz');
    expect(antwort).toEqual({ ok: false, error: 'collision', code: 'collision' });
    expect(einschuebe).toBe(3);
    expect(rundrufe).toEqual([]);
    expect(ausgesetzt.size).toBe(0);
    expect(mddStore.getNote(behaelter(mdd)).text).toBe('eigene Notiz');
  });

  it('defekte Begleitdatei: genau einmal ausgesetzt, danach «suspended», die Datei bleibt', async () => {
    const { doc, mdd } = dokument();
    fs.writeFileSync(mdd, '{ kaputt', 'utf8');
    const { schreibe, ausgesetzt, meldungen, rundrufe } = kanal();
    const erste = await schreibe({}, doc, 'neue Notiz');
    expect(erste.ok).toBe(false);
    // 4T-003135: Der Grund steht als Kennung in der Antwort.
    expect(erste.code).toBe('defekt');
    expect(ausgesetzt.size).toBe(1);
    expect(meldungen).toHaveLength(1);
    const zweite = await schreibe({}, doc, 'neue Notiz');
    expect(zweite).toEqual({ ok: false, error: 'suspended' });
    expect(meldungen).toHaveLength(1);
    expect(rundrufe).toEqual([]);
    expect(lies(mdd)).toBe('{ kaputt');
  });

  it('gelungen: die Notiz steht in der Datei, der Rundruf note:changed kommt genau einmal', async () => {
    const { doc, mdd } = dokument();
    const { schreibe, rundrufe } = kanal();
    const antwort = await schreibe({}, doc, 'neue Notiz');
    expect(antwort).toMatchObject({ ok: true, note: { text: 'neue Notiz' } });
    expect(mddStore.getNote(behaelter(mdd)).text).toBe('neue Notiz');
    expect(rundrufe).toEqual([['note:changed', { path: path.resolve(doc), note: antwort.note }]]);
  });
});
