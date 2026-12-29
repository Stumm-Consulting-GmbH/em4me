// 4T-003598: Der Schutz der Definition und der Index lesen denselben Dateikopf.
//
// Zwei Ebenen: (1) die Lesart des Schutzes gegen den Parser des Index, über alle
// Zeichen, die hinter der Schluss-Zeile stehen können; (2) die drei Schreibwege
// einer ganzen Datei über einem echten Bereichs-Index: Speichern, Speichern unter
// und Ersetzen im Bereich.
//
// Ohne Oberfläche; keine Aussage wartet auf eine feste Zeit.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { merkeZwischenspeicher, warteAufZwischenspeicher } from './index-abbau-helfer.js';

const require_ = createRequire(import.meta.url);
const lade = (modul) => require_(`../../src/main/${modul}`);
const { parseContent } = lade('index/parse.js');
const backlinks = lade('backlinks.js');
const reihe = lade('documents/schreib-reihe.js');
const { registerFilesIpc } = lade('ipc/files.js');
const saveGuard = lade('documents/save-guard.js');
const { erzeugeDefinitionsSchutz, mitBereichsWurzel } = lade('database/definitions-schutz.js');
const { erzeugeRechteFuer } = lade('database/record-regel-berechtigung.js');
const { sucheImBereich } = lade('area/area-search.js');
const { createAreaReplace } = lade('area/area-replace.js');

const NBSP = '\u00a0';

// Ein Text-Wert über mehrere Zeilen; `zeile` ist seine mittlere Zeile.
const mitTextWert = (text, zeile) =>
  text.replace('\n---\nText', `\nnotiz: "a\n${zeile}\n  b"\n---\nText`);

const STECKBRIEF = [
  '---',
  'db-database:',
  '  roles:',
  '    chef: all',
  '    gast:',
  '      Library: [update]',
  '  users:',
  '    anna: gast',
  '---',
  'Text',
  '',
].join('\n');

const LIBRARY = ['---', 'db-table:', '  fields:', '    - name: titel', '---', 'Text', ''].join(
  '\n',
);

let ordner = [];
const offeneWurzeln = new Set();

beforeEach(() => reihe._ruecksetzenFuerPruefungen());

afterEach(async () => {
  reihe._ruecksetzenFuerPruefungen();
  const gemerkt = merkeZwischenspeicher(offeneWurzeln);
  vi.useFakeTimers();
  for (const wurzel of offeneWurzeln) backlinks.releaseRoot(wurzel);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  await warteAufZwischenspeicher(gemerkt);
  offeneWurzeln.clear();
  for (const dir of ordner) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Griff noch gesperrt: Der Rest im Temp-Ordner ist unkritisch.
    }
  }
  ordner = [];
});

// Ein Bereich mit Steckbrief und Tabelle und dem Schutz der Verdrahtung.
async function oeffne({ steckbrief = STECKBRIEF, library = LIBRARY } = {}) {
  const wurzel = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-kopf-ende-')));
  ordner.push(wurzel);
  offeneWurzeln.add(wurzel);
  const d = path.join(wurzel, 'Datenbank.md');
  const l = path.join(wurzel, 'Library.md');
  fs.writeFileSync(d, steckbrief, 'utf8');
  fs.writeFileSync(l, library, 'utf8');
  await vi.waitFor(
    () => {
      if (backlinks.backlinksFor(l, undefined, wurzel).status === 'indexing')
        throw new Error('Der Index liest noch ein.');
    },
    { timeout: 10_000, interval: 10 },
  );

  const gespeichert = (pfad, w) => backlinks.datenbankSicht(pfad, w, { ohnePuffer: true });
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: (w) => gespeichert(null, w),
    fsp: fs.promises,
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc' }),
  });
  reihe.setzeDefinitionsPruefung(
    mitBereichsWurzel(
      erzeugeDefinitionsSchutz({
        tabellenSicht: gespeichert,
        rechteFuer,
        erweiterungAktiv: () => true,
      }),
      () => [wurzel],
    ),
  );

  let ziel = null;
  const kanaele = new Map();
  registerFilesIpc((name, ruf) => kanaele.set(name, ruf), {
    dialog: {
      showSaveDialog: async () => ({ canceled: false, filePath: ziel }),
      showMessageBox: async () => ({ response: 0 }),
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => ({ rootPath: wurzel }),
    tForWindow: (_fenster, schluessel) => schluessel,
    isMddPath: () => false,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile() {},
    unwatchFile() {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: async () => ({ ok: true }),
    saveGuard,
    pushRecent() {},
    getStore: () => null,
    readAreaLinks: async () => [],
    bereichFehltFuer: async () => false,
  });
  const { ersetzeImBereich } = createAreaReplace({
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddOnSave: async () => ({ ok: true }),
  });

  return {
    wurzel,
    d,
    l,
    // Die Rolle nach dem erneuten Einlesen beider Dateien.
    async rolle() {
      expect(backlinks.trageDateienNach(wurzel, [d, l])).toBe(true);
      return (await rechteFuer(wurzel)).rolle;
    },
    speichere: (pfad, text) =>
      kanaele.get('file:save')({ sender: { id: 1 } }, pfad, text, {
        expected: fs.readFileSync(pfad, 'utf8'),
      }),
    speichereUnter(pfad, text) {
      ziel = pfad;
      return kanaele.get('file:saveAs')({ sender: { id: 1 } }, pfad, text);
    },
    async ersetze(muster, ersetzung) {
      const suche = await sucheImBereich(wurzel, { muster, flags: 'gm', generation: 1 });
      const dateien = suche.treffer.map(({ sprung }) => ({
        pfad: sprung.kennung,
        offsets: [sprung.offset],
      }));
      expect(dateien).toHaveLength(1);
      return ersetzeImBereich(wurzel, { muster, flags: 'gm', ersetzung, dateien });
    },
  };
}

// Schreibweisen der Zeile, die einen Dateikopf beenden kann.
const ZEILEN = [
  ['drei Striche mit geschütztem Leerzeichen', `---${NBSP}`],
  ['drei Punkte mit geschütztem Leerzeichen', `...${NBSP}`],
  ['drei Striche mit schmalem Leerzeichen', '---\u202f'],
  ['drei Striche mit Seitenvorschub', '---\f'],
  ['drei Striche mit Tabulator', '---\t'],
];

describe('Kopf-Ende: Schutz und Index', () => {
  const frage = (alterText, neuerText) =>
    erzeugeDefinitionsSchutz({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: 'w' } }),
      rechteFuer: async () => ({
        status: 'ready',
        rolle: 'gast',
        rechte: { Library: { create: true, update: true, delete: true, define: false } },
      }),
      erweiterungAktiv: () => true,
    })({ pfad: 'Library.md', alterText, neuerText });

  // Verliert die Datei im Index ihre Marke, verlangt das Speichern `define`.
  it.each([
    ['Steckbrief', STECKBRIEF, 'database'],
    ['Tabelle', LIBRARY, 'table'],
  ])('jedes Zeichen hinter der Zeile, %s', async (_name, text, marke) => {
    const offeneFaelle = [];
    const verloren = [];
    for (let c = 0; c <= 0xffff; c++) {
      if (c >= 0xd800 && c <= 0xdfff) continue;
      // Geprüft wird jedes Zeichen des Leerraums und eine Stichprobe der übrigen.
      const zeichen = String.fromCharCode(c);
      if (zeichen.trim() !== '' && c % 997 !== 0) continue;
      for (const striche of ['---', '...']) {
        const neu = mitTextWert(text, `${striche}${zeichen}`);
        if (parseContent('Library.md', neu).dbKinds.includes(marke)) continue;
        verloren.push(c);
        if (!(await frage(text, neu)).abgewiesen) offeneFaelle.push(c.toString(16));
      }
    }
    expect(verloren).toContain(0xa0);
    expect(offeneFaelle).toEqual([]);
  });

  it.each([
    ['Schlüssel vor der Zeile', (zeile) => mitTextWert(STECKBRIEF, zeile)],
    [
      'Schlüssel hinter der Zeile',
      (zeile) => STECKBRIEF.replace('---\n', `---\nnotiz: "a\n${zeile}\n  b"\n`),
    ],
  ])('%s', async (_name, baue) => {
    for (const [, zeile] of ZEILEN) {
      const urteil = await frage(STECKBRIEF, baue(zeile));
      expect(urteil).toMatchObject({ abgewiesen: true, code: 'defineNichtErlaubt' });
    }
  });

  it('eine Datei, deren Kopf allein der Index erkennt, ist eine Definition', async () => {
    const nurIndex = STECKBRIEF.replace('\n---\nText', `\n---${NBSP}\nText`);
    expect(parseContent('x.md', nurIndex).dbKinds).toEqual(['database']);
    expect(await frage(nurIndex, nurIndex.replace('[update]', '[create]'))).toMatchObject({
      abgewiesen: true,
      art: 'steckbrief',
    });
    expect((await frage(nurIndex, `${nurIndex}Mehr Text\n`)).abgewiesen).toBe(false);
  });

  it('ein sehr langer Kopf zählt auch, wenn allein der Index sein Ende erkennt', async () => {
    const nurIndex = STECKBRIEF.replace('\n---\nText', `\n---${NBSP}\nText`);
    const fuellung = `# ${'x'.repeat(98)}\n`.repeat(340_000);
    const lang = nurIndex.replace('---\n', `---\n${fuellung}`);
    expect(await frage(nurIndex, lang)).toMatchObject({ abgewiesen: true, art: 'steckbrief' });
  });

  it.each([
    ['vordere Hälfte eines Zeichenpaars', 'a\ud83db'],
    ['hintere Hälfte eines Zeichenpaars', 'a\ude00b'],
  ])('Vergleich mit dem Text, wie er gespeichert wird: %s', async (_name, wert) => {
    for (const [text, art] of [
      [STECKBRIEF, 'steckbrief'],
      [LIBRARY, 'tabelle'],
    ]) {
      const neu = text.replace('---\n', `---\nnotiz: ${wert}\n`);
      expect(await frage('Text\n', neu)).toMatchObject({ abgewiesen: true, art });
      // Unverändert bleibt es frei, auch gegen den gespeicherten Stand.
      const gespeichert = Buffer.from(neu, 'utf8').toString('utf8');
      expect((await frage(gespeichert, `${neu}Mehr Text\n`)).lage).toBe('unveraendert');
    }
  });

  it('Gegenprobe: ein vollständiges Zeichenpaar im Dateikopf', async () => {
    const paar = 'notiz: a\ud83d\ude00b\n';
    expect((await frage('Text\n', `---\n${paar}---\nText\n`)).lage).toBe('keineDefinition');
    const steckbrief = STECKBRIEF.replace('---\n', `---\n${paar}`);
    expect((await frage(steckbrief, `${steckbrief}Mehr\n`)).lage).toBe('unveraendert');
    expect((await frage(STECKBRIEF, steckbrief)).lage).toBe('unveraendert');
  });

  it('Gegenproben: ohne Änderung der Definition bleibt das Speichern frei', async () => {
    for (const [, zeile] of ZEILEN.slice(0, 3)) {
      const mitZeile = mitTextWert(STECKBRIEF, zeile);
      expect(await frage(mitZeile, `${mitZeile}Mehr Text\n`)).toMatchObject({
        abgewiesen: false,
        lage: 'unveraendert',
      });
      const imRumpf = `${STECKBRIEF}${zeile}\nMehr Text\n`;
      expect((await frage(STECKBRIEF, imRumpf)).abgewiesen).toBe(false);
      const dokument = `---\ntitle: Notiz\n---\n${zeile}\n`;
      expect((await frage('Text\n', dokument)).lage).toBe('keineDefinition');
    }
    const windows = STECKBRIEF.replaceAll('\n', '\r\n');
    expect((await frage(STECKBRIEF, `\uFEFF${windows}`)).lage).toBe('unveraendert');
  });
});

describe('Kopf-Ende: die drei Schreibwege', () => {
  const dateien = [
    ['Steckbrief', 'd', STECKBRIEF],
    ['Tabelle', 'l', LIBRARY],
  ];

  it.each(dateien)('Speichern, %s', async (_name, datei, text) => {
    const b = await oeffne();
    expect(await b.rolle()).toBe('gast');
    expect(await b.speichere(b[datei], mitTextWert(text, `---${NBSP}`))).toMatchObject({
      ok: false,
      code: 'defineNichtErlaubt',
    });
    expect(fs.readFileSync(b[datei], 'utf8')).toBe(text);
    expect(await b.rolle()).toBe('gast');
  });

  it.each(dateien)('Speichern unter, %s', async (_name, datei, text) => {
    const b = await oeffne();
    const antwort = await b.speichereUnter(b[datei], mitTextWert(text, `...${NBSP}`));
    expect(antwort).toMatchObject({ ok: false, code: 'defineNichtErlaubt' });
    expect(fs.readFileSync(b[datei], 'utf8')).toBe(text);
    expect(await b.rolle()).toBe('gast');
  });

  it('Speichern unter neuem Namen, eine Definition, die allein der Index erkennt', async () => {
    const b = await oeffne();
    const neu = path.join(b.wurzel, 'Neu.md');
    const text = LIBRARY.replace('\n---\nText', `\n---${NBSP}\nText`);
    expect(await b.speichereUnter(neu, text)).toMatchObject({
      ok: false,
      code: 'defineNichtErlaubt',
    });
    expect(fs.existsSync(neu)).toBe(false);
  });

  it('Vergleich mit dem Text, wie er gespeichert wird: Speichern und Speichern unter', async () => {
    const b = await oeffne();
    const text = STECKBRIEF.replace('---\n', '---\nnotiz: a\ud83db\n');
    const abweisung = { ok: false, code: 'defineNichtErlaubt' };
    const notiz = path.join(b.wurzel, 'Notiz.md');
    fs.writeFileSync(notiz, 'Text\n', 'utf8');
    expect(await b.speichere(notiz, text)).toMatchObject(abweisung);
    expect(fs.readFileSync(notiz, 'utf8')).toBe('Text\n');
    const neu = path.join(b.wurzel, 'Neu.md');
    expect(await b.speichereUnter(neu, text)).toMatchObject(abweisung);
    expect(fs.existsSync(neu)).toBe(false);
    expect(await b.rolle()).toBe('gast');
  });

  it.each(ZEILEN)(
    'Speichern ohne Änderung der Definition gelingt, mit Änderung nicht: %s',
    async (_name, zeile) => {
      const library = LIBRARY.replace('\n---\nText', `\n${zeile}\nText`);
      const b = await oeffne({ library });
      expect(await b.rolle()).toBe('gast');
      const neu = `${library}Mehr Text\n`;
      expect((await b.speichere(b.l, neu)).ok).toBe(true);
      expect(fs.readFileSync(b.l, 'utf8')).toBe(neu);
      // Die Definition selbst bleibt dabei geschützt.
      expect(await b.speichere(b.l, neu.replace('titel', 'anders'))).toMatchObject({
        ok: false,
        code: 'defineNichtErlaubt',
      });
    },
  );

  it.each(dateien)('Ersetzen im Bereich, %s', async (_name, datei, text) => {
    const vorher = mitTextWert(text, '---MARKE');
    const b = await oeffne(datei === 'd' ? { steckbrief: vorher } : { library: vorher });
    expect(await b.rolle()).toBe('gast');
    const ergebnis = await b.ersetze('MARKE', NBSP);
    expect(ergebnis.fehlgeschlagen).toEqual([{ pfad: b[datei], grund: 'defineNichtErlaubt' }]);
    expect(fs.readFileSync(b[datei], 'utf8')).toBe(vorher);
    expect(await b.rolle()).toBe('gast');
  });

  it('Gegenprobe: Mit dem Recht zum Definieren wird gespeichert', async () => {
    const steckbrief = STECKBRIEF.replace('anna: gast', 'anna: chef');
    const b = await oeffne({ steckbrief });
    const neu = mitTextWert(LIBRARY, `---${NBSP}`);
    expect((await b.speichere(b.l, neu)).ok).toBe(true);
    expect(fs.readFileSync(b.l, 'utf8')).toBe(neu);
  });
});
