// 4T-003584: Der Index liest die Marken einer Datei unabhängig von ihrer Größe.
//
// Zwei Ebenen: (1) der Parser an echten Dateien, samt den Gegenproben an
// gewöhnlichen Dokumenten; (2) die Datenbank über einem echten Bereichs-Index,
// geändert über den echten Speicher-Kanal `file:save`.
// Der Aufbau des Bereichs nutzt den asynchronen Lese-Weg des Index, das
// Nachtragen nach dem Speichern den synchronen.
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
const { parseFile, parseFileAsync } = lade('index/parse.js');
const backlinks = lade('backlinks.js');
const { indexes } = lade('index/store.js');
const reihe = lade('documents/schreib-reihe.js');
const {
  emptyCacheContainer,
  serializeCacheContainer,
  MDDA_CACHE_FILENAME,
  MDDA_CACHE_SCHEMA_VERSION,
} = lade('documents/mdd-store.js');
const { registerFilesIpc } = lade('ipc/files.js');
const saveGuard = lade('documents/save-guard.js');
const { erzeugeDefinitionsSchutz, mitBereichsWurzel } = lade('database/definitions-schutz.js');
const { erzeugeEingriffsSchutz } = lade('database/eingriffs-schutz.js');
const { zeilenMarken } = lade('index/parse.js');
// Wertet der Index den Kopf dieses Textes nur nach Zeilen aus?
const kopfUeberObergrenze = (text) => zeilenMarken(text) !== null;
const { rechteZumSchreiben } = lade('database/table-catalog.js');
const { erzeugeRechteFuer, berechtigungRegel } = lade('database/record-regel-berechtigung.js');
const { loeschschutzRegel } = lade('database/record-regel-loeschschutz.js');
const { erzeugePruefNaht } = lade('database/record-regeln.js');
const { erzeugeSchreibSchnittstelle } = lade('database/record-auftrag.js');
const { erzeugeSperrVerwaltung } = lade('database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = lade('database/intent-log.js');
const { erzeugeWiederanlauf } = lade('database/intent-recovery.js');

// Die Fälle schreiben und lesen große Dateien; unter Last dauert das länger.
vi.setConfig({ testTimeout: 120_000 });

const MB = 1024 * 1024;
// Der Kopf einer großen Datei wird zuerst in diesem Ausschnitt gesucht.
const ERSTER_AUSSCHNITT = 64 * 1024;
const ZEILE = 'Notiz ohne Bedeutung, nur Text im Rumpf.\n';
const KOPF_ZEILE = '# Notiz im Dateikopf\n';
const rumpf = (mb) => ZEILE.repeat(Math.ceil((mb * MB) / ZEILE.length));
const kopfNotizen = (mb) => KOPF_ZEILE.repeat(Math.ceil((mb * MB) / KOPF_ZEILE.length));
// Notiz-Zeilen am Anfang des Dateikopfs.
const mitKopfNotizen = (text, mb) => text.replace('---\n', `---\n${kopfNotizen(mb)}`);

// Dieselbe Angabe, der Bindestrich im Schlüssel als Ersatz-Zeichen geschrieben.
const ersatzZeichen = (text) => text.replace(/^db-(\w+):/m, '"db\\x2d$1":');
const folgeZeile = (text) => text.replace(/^(db-\w+):/m, '? $1\n:');

// `gast` darf an «Ausleihe» alles, an «Library» ändern und löschen, nicht definieren.
const STECKBRIEF = [
  '---',
  'db-database:',
  '  roles:',
  '    chef: all',
  '    gast:',
  '      Ausleihe: [create, update, delete, define]',
  '      Library: [update, delete]',
  '    leser:',
  '      Library: [update]',
  '  users:',
  '    anna: gast',
  '    lea: leser',
  '---',
  'Text',
  '',
].join('\n');

const LIBRARY = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: titel',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Buch',
  '```',
  '',
].join('\n');

const AUSLEIHE = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: buch',
  '      type: record',
  '      options:',
  '        table: Library',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| r-00001',
  '```',
  '',
].join('\n');

let ordner = [];
const offeneWurzeln = new Set();

function neuerOrdner() {
  const dir = path.resolve(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-grosse-db-')));
  ordner.push(dir);
  return dir;
}

function schreibe(dir, name, text) {
  const pfad = path.join(dir, name);
  fs.writeFileSync(pfad, text, 'utf8');
  return pfad;
}

beforeEach(() => reihe._ruecksetzenFuerPruefungen());

afterEach(async () => {
  reihe._ruecksetzenFuerPruefungen();
  await baueIndexAb();
  for (const dir of ordner) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Griff noch gesperrt: Der Rest im Temp-Ordner ist unkritisch.
    }
  }
  ordner = [];
});

async function baueIndexAb() {
  const gemerkt = merkeZwischenspeicher(offeneWurzeln);
  vi.useFakeTimers();
  for (const wurzel of offeneWurzeln) backlinks.releaseRoot(wurzel);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  await warteAufZwischenspeicher(gemerkt);
  offeneWurzeln.clear();
}

// --- Der Parser -------------------------------------------------------------------------

describe('Marken einer großen Datei', () => {
  // Beide Lese-Wege des Index müssen dieselbe Antwort geben.
  async function marken(text) {
    const pfad = schreibe(neuerOrdner(), 'Datei.md', text);
    const sync = parseFile(pfad);
    const asynchron = await parseFileAsync(pfad);
    expect(asynchron).toEqual(sync);
    return { groesse: fs.statSync(pfad).size, ergebnis: sync };
  }

  it.each([
    ['Steckbrief, Text im Rumpf', STECKBRIEF + rumpf(10.2), ['database']],
    ['Steckbrief, Notizen im Dateikopf', mitKopfNotizen(STECKBRIEF, 10.6), ['database']],
    ['Tabelle, Text im Rumpf', LIBRARY + rumpf(10.2), ['table']],
    ['Tabelle, Notizen im Dateikopf', mitKopfNotizen(LIBRARY, 10.6), ['table']],
    [
      'Tabelle und Steckbrief in einer Datei',
      `---\ndb-table:\n  fields: []\ndb-database:\n  roles: {}\n---\n${rumpf(10.2)}`,
      ['table', 'database'],
    ],
    [
      'Byte-Order-Mark und Windows-Zeilenenden',
      `\uFEFF${(STECKBRIEF + rumpf(10.5)).replace(/\n/g, '\r\n')}`,
      ['database'],
    ],
    ['Schluss-Zeile mit drei Punkten', `---\ndb-database:\n...\n${rumpf(10.2)}`, ['database']],
  ])('%s: Die Marke bleibt', async (_name, text, erwartet) => {
    const { groesse, ergebnis } = await marken(text);
    expect(groesse).toBeGreaterThan(10 * MB);
    expect(ergebnis.dbKinds).toEqual(erwartet);
  });

  it('Gegenprobe: eine Datei unter der Grenze liest der Index wie bisher ganz', async () => {
    const { groesse, ergebnis } = await marken(STECKBRIEF + rumpf(9.9));
    expect(groesse).toBeLessThan(10 * MB);
    expect(ergebnis.dbKinds).toEqual(['database']);
    expect(ergebnis.hash).not.toBe('');
  });

  it('alles Übrige einer großen Datei bleibt außerhalb des Index', async () => {
    const kopf =
      '---\naliases: [Kurz]\ntags: [rot]\nstatus: offen\ndb-database:\ndb-form:\n  table: Library\n---\n';
    const { ergebnis } = await marken(
      `${kopf}# Titel\n[[Ziel]] #blau\n- [ ] Aufgabe\n${rumpf(10.2)}`,
    );
    const leer = parseFile(schreibe(neuerOrdner(), 'Leer.md', ''));
    expect(ergebnis).toEqual({ ...leer, hash: '', dbKinds: ['database'] });
  });

  it.each([
    ['ohne Dateikopf', rumpf(10.2)],
    ['mit gewöhnlichem Dateikopf', `---\ntitle: Notiz\n---\n${rumpf(10.2)}`],
    ['mit Trennlinie in Zeile 1 und ohne Schluss-Zeile', `---\nText\n${rumpf(10.2)}`],
    ['mit Text hinter den drei Strichen', `--- Text\ndb-database:\n---\n${rumpf(10.2)}`],
    ['mit dem Schlüssel nur im Rumpf', `Text\n---\ndb-database:\n---\n${rumpf(10.2)}`],
  ])('Gegenprobe gewöhnliches Dokument %s: keine Marke', async (_name, text) => {
    const { ergebnis } = await marken(text);
    expect(ergebnis.dbKinds).toEqual([]);
  });

  it('der erste Ausschnitt schneidet ein Umlaut-Zeichen: Die Marke bleibt', async () => {
    // Ungerade Länge der Zeile davor, damit die Schnittstelle in ein «ä» fällt.
    const vorne = '---\n#';
    const text = `${vorne}${'ä'.repeat(ERSTER_AUSSCHNITT)}\ndb-database:\n---\n${rumpf(10.2)}`;
    expect((ERSTER_AUSSCHNITT - vorne.length) % 2).toBe(1);
    expect((await marken(text)).ergebnis.dbKinds).toEqual(['database']);
  });

  it('der erste Ausschnitt endet mitten in einer Zeile, die mit drei Strichen beginnt', async () => {
    // Am Schnitt steht `---`, die Zeile geht aber weiter und schließt nicht.
    const vorne = '---\nnotiz: |\n';
    const fuellung = ERSTER_AUSSCHNITT - vorne.length - '\n---'.length;
    const text = `${vorne}  ${'a'.repeat(fuellung - 2)}\n---weiter: 1\ndb-database:\n---\n${rumpf(10.2)}`;
    expect(Buffer.from(text.slice(0, ERSTER_AUSSCHNITT)).toString().endsWith('\n---')).toBe(true);
    // Der Kopf ist gültiges YAML und trägt den Schlüssel erst hinter dem Schnitt.
    expect((await marken(text)).ergebnis.dbKinds).toEqual(['database']);
  });

  // Über der Obergrenze zählen die Zeilen des Kopfs: Wer den Schlüssel nennt,
  // behält seine Marke, alles andere ist ein gewöhnliches Dokument.
  it.each([
    ['Steckbrief', () => mitKopfNotizen(STECKBRIEF, 33), ['database']],
    ['Tabelle', () => mitKopfNotizen(LIBRARY, 33), ['table']],
    [
      'Tabelle mit BOM und CRLF',
      () => `\uFEFF${mitKopfNotizen(LIBRARY, 33).replaceAll('\n', '\r\n')}`,
      ['table'],
    ],
    [
      'Schlüssel in Anführungszeichen',
      () => mitKopfNotizen(STECKBRIEF, 33).replace('db-database:', '"db-database":'),
      ['database'],
    ],
    ['Schlüssel ohne Kopf-Ende', () => `---\n${kopfNotizen(33)}db-database:\n  roles:\n`, []],
    ['Trennlinie oben, kein Kopf-Ende', () => `---\n${rumpf(33)}`, []],
    ['Trennlinie oben, die zweite nach der Obergrenze', () => `---\n${rumpf(33)}---\nText\n`, []],
    [
      'Schlüssel nur mitten im Satz',
      () => `---\n${rumpf(33)}Der Schlüssel db-database: steht im Satz.\n`,
      [],
    ],
    ['Schlüssel erst nach dem Kopf-Ende', () => `---\n${kopfNotizen(33)}---\ndb-database:\n`, []],
    ['eine einzige lange Zeile', () => `---\n${'x'.repeat(33 * MB)}db-database:\n`, []],
  ])('Kopf über der Obergrenze: %s', async (_name, text, erwartet) => {
    expect((await marken(text())).ergebnis.dbKinds).toEqual(erwartet);
  });

  it('der Schlüssel liegt auf dem Schnitt zweier Lese-Blöcke: Die Marke bleibt', async () => {
    const block = 4 * MB;
    const kopf = `---\n${kopfNotizen(35)}`.slice(0, 9 * block - 40);
    const text = `${kopf.slice(0, kopf.lastIndexOf('\n') + 1)}`;
    const fuell = `#${'n'.repeat(9 * block - 5 - text.length - 2)}\n`;
    const ganz = `${text}${fuell}db-database:\n  roles: {}\n---\n`;
    expect(ganz.slice(0, 9 * block).endsWith('\ndb-da')).toBe(true);
    expect((await marken(ganz)).ergebnis.dbKinds).toEqual(['database']);
  });

  it('eine nicht lesbare Datei bleibt ein Lese-Fehler', async () => {
    const fehlt = path.join(neuerOrdner(), 'Fehlt.md');
    expect(parseFile(fehlt)).toBeNull();
    expect(await parseFileAsync(fehlt)).toBeNull();
  });

  it('eine beim Lesen gekürzte Datei ist ein Lese-Fehler, keine Datei ohne Marke', async () => {
    const pfad = schreibe(neuerOrdner(), 'Datei.md', STECKBRIEF + rumpf(10.2));
    const lesen = vi.spyOn(fs, 'readSync').mockReturnValue(0);
    try {
      expect(parseFile(pfad)).toBeNull();
      expect(await parseFileAsync(pfad)).toBeNull();
      expect(lesen).toHaveBeenCalledTimes(2);
    } finally {
      lesen.mockRestore();
    }
  });
});

// --- Die Datenbank über einem echten Bereich ----------------------------------------------

async function warteAufIndex(wurzel, pfad) {
  offeneWurzeln.add(wurzel);
  await vi.waitFor(
    () => {
      if (backlinks.backlinksFor(pfad, undefined, wurzel).status === 'indexing')
        throw new Error('Der Index liest noch ein.');
    },
    { timeout: 60_000, interval: 10 },
  );
}

// Öffnet einen Bereich mit Steckbrief und zwei Tabellen und hängt die
// Schutz-Regeln der Verdrahtung ein.
async function oeffne({ steckbrief = STECKBRIEF, library = LIBRARY, ausleihe = AUSLEIHE } = {}) {
  const wurzel = neuerOrdner();
  const d = schreibe(wurzel, 'Datenbank.md', steckbrief);
  const l = schreibe(wurzel, 'Library.md', library);
  const a = schreibe(wurzel, 'Ausleihe.md', ausleihe);
  await warteAufIndex(wurzel, l);
  return { wurzel, d, l, a, ...regeln(wurzel) };
}

function regeln(wurzel, benutzer = 'anna') {
  const gespeichert = (pfad, w) => backlinks.datenbankSicht(pfad, w, { ohnePuffer: true });
  const herkunft = () => ({ benutzer, rechner: 'pc' });
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: (w) => gespeichert(null, w),
    fsp: fs.promises,
    herkunft,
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
  const eingriff = erzeugeEingriffsSchutz({
    tabellenSicht: gespeichert,
    erweiterungAktiv: () => true,
    rechteDerSicht: (sicht, { zusatzNamen = [] } = {}) =>
      rechteZumSchreiben({ sicht, fsp: fs.promises, herkunft, zusatzNamen }),
  });

  const kanaele = new Map();
  registerFilesIpc((name, ruf) => kanaele.set(name, ruf), {
    dialog: {
      showSaveDialog: async () => ({ canceled: true }),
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

  const leseKonfig = async () => undefined;
  const sperrVerwaltung = erzeugeSperrVerwaltung({ leseKonfig });
  const schnittstelle = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll: erzeugeAbsichtsProtokoll({ sperrVerwaltung, leseKonfig }),
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      leseKonfig,
      erweiterungAktiv: () => true,
    }),
    erweiterungAktiv: () => true,
    herkunft,
    warteAbstaende: [],
    rechteFuer,
    pruefNaht: erzeugePruefNaht({
      regeln: [berechtigungRegel, loeschschutzRegel],
      tabellenSicht: (w) => backlinks.datenbankSicht(null, w),
      rechteFuer,
    }),
  });

  return {
    eingriff,
    rolle: async () => (await rechteFuer(wurzel)).rolle,
    // Speichert wie der Editor und trägt die Datei im Index nach.
    async speichere(pfad, text) {
      const antwort = await kanaele.get('file:save')({ sender: { id: 1 } }, pfad, text, {
        expected: fs.readFileSync(pfad, 'utf8'),
      });
      expect(backlinks.trageDateienNach(wurzel, [pfad])).toBe(true);
      return antwort;
    },
    async loesche(tabelle, id, erwartet) {
      const antwort = await schnittstelle.fuehreAuftragAus(wurzel, {
        anweisungen: [{ tabelle, art: 'delete', id, erwartet }],
      });
      return {
        ok: antwort.ok,
        codes: (antwort.lagen || []).map((lage) => (lage.naht ? lage.naht.code : lage.code)),
      };
    },
  };
}

// Steckbrief, Definition einer Tabelle, Datensatz und Datei, je einzeln.
async function pruefeRegeln(b) {
  const vorher = [b.d, b.l, b.a].map((p) => fs.readFileSync(p, 'utf8'));
  const abweisung = { ok: false, code: 'defineNichtErlaubt' };

  expect(await b.rolle()).toBe('gast');
  const steckbrief = fs.readFileSync(b.d, 'utf8');
  expect(
    await b.speichere(b.d, steckbrief.replace('Library: [update, delete]', 'Library: [define]')),
  ).toMatchObject(abweisung);
  expect(await b.speichere(b.d, 'Text ohne Steckbrief\n')).toMatchObject(abweisung);
  const tabelle = fs.readFileSync(b.l, 'utf8');
  expect(await b.speichere(b.l, tabelle.replace('- name: titel', '- name: anders'))).toMatchObject(
    abweisung,
  );
  expect(await b.loesche('Library.md', 'r-00001', { titel: 'Buch' })).toEqual({
    ok: false,
    codes: ['regelLoeschenAbhaengige'],
  });
  for (const pfad of [b.d, b.l])
    expect(await b.eingriff.pruefeDatei({ pfad, bereichsWurzel: b.wurzel })).toMatchObject({
      abgewiesen: true,
      code: 'defineNichtErlaubt',
    });
  expect(
    await b.eingriff.pruefeOrdner({ ordner: b.wurzel, bereichsWurzel: b.wurzel }),
  ).toMatchObject({ abgewiesen: true });

  // Keine Datei hat sich bewegt.
  const nachher = [b.d, b.l, b.a].map((p) => fs.readFileSync(p, 'utf8'));
  expect(nachher.every((text, i) => text === vorher[i])).toBe(true);
}

describe('Datenbank mit großen Dateien', () => {
  it('Ausgangslage', async () => {
    await pruefeRegeln(await oeffne());
  });

  it.each([
    ['Steckbrief, Text im Rumpf', 'd', (t) => t + rumpf(10.2)],
    ['Steckbrief, Notizen im Dateikopf', 'd', (t) => mitKopfNotizen(t, 10.6)],
    ['Tabelle, Text im Rumpf', 'l', (t) => t + rumpf(10.2)],
    ['abhängige Tabelle, Text im Rumpf', 'a', (t) => t + rumpf(10.2)],
  ])('nach dem Speichern: %s', async (_name, datei, gross) => {
    const b = await oeffne();
    const antwort = await b.speichere(b[datei], gross(fs.readFileSync(b[datei], 'utf8')));
    expect(antwort.ok).toBe(true);
    expect(fs.statSync(b[datei]).size).toBeGreaterThan(10 * MB);
    await pruefeRegeln(b);
  });

  it('beim Öffnen des Bereichs', async () => {
    await pruefeRegeln(
      await oeffne({ steckbrief: STECKBRIEF + rumpf(10.2), library: LIBRARY + rumpf(10.2) }),
    );
  });

  // Ein langer Kopf, der schon auf der Platte liegt, behält seine Regeln.
  it('Steckbrief mit langem Dateikopf', async () => {
    const b = await oeffne({ steckbrief: mitKopfNotizen(STECKBRIEF, 33) });
    expect(await b.rolle()).toBe('gast');
    const gross = fs.readFileSync(b.d, 'utf8');
    const abweisung = { ok: false, code: 'defineNichtErlaubt' };
    expect(await b.speichere(b.d, gross.replace('\n---\nText', '\nText'))).toMatchObject(abweisung);
    expect(await b.speichere(b.l, LIBRARY.replace('titel', 'anders'))).toMatchObject(abweisung);
  });

  it('Tabelle mit langem Dateikopf', async () => {
    const b = await oeffne({ library: mitKopfNotizen(LIBRARY, 33) });
    expect(await b.speichere(b.d, 'Text ohne Steckbrief\n')).toMatchObject({
      ok: false,
      code: 'defineNichtErlaubt',
    });
    expect(await b.rolle()).toBe('gast');
    expect((await b.loesche('Library.md', 'r-00001', { titel: 'Buch' })).ok).toBe(false);
  });

  // Einen Kopf, den der Index nicht mehr ganz auswertet, wertet das Speichern als
  // Änderung der Definition.
  it.each([
    ['Steckbrief', 'd', (t) => t],
    ['Steckbrief, Schlüssel mit Ersatz-Zeichen', 'd', ersatzZeichen],
    ['Steckbrief, Doppelpunkt in der Folgezeile', 'd', folgeZeile],
    ['Tabelle', 'l', (t) => t],
    ['Tabelle, Schlüssel mit Ersatz-Zeichen', 'l', ersatzZeichen],
    ['Tabelle, Doppelpunkt in der Folgezeile', 'l', folgeZeile],
  ])('langer Dateikopf beim Speichern: %s', async (_name, datei, schreibweise) => {
    const b = await oeffne();
    const vorher = fs.readFileSync(b[datei], 'utf8');
    expect(await b.speichere(b[datei], mitKopfNotizen(schreibweise(vorher), 33))).toMatchObject({
      ok: false,
      code: 'defineNichtErlaubt',
    });
    expect(fs.readFileSync(b[datei], 'utf8')).toBe(vorher);
    await pruefeRegeln(b);
  });

  // Ein Dokument, das der Index bei langem Dateikopf als Definition führt.
  const LANG = kopfNotizen(33);
  it.each([
    [
      'Steckbrief im Block-Text',
      () => `---\n${LANG}notiz: |\n  db-database:\n    x: 1\n---\nText\n`,
    ],
    ['Tabelle im Block-Text', () => `---\n${LANG}notiz: |\n  db-table:\n    x: 1\n---\nText\n`],
    ['nicht lesbarer Dateikopf', () => `---\n${LANG}db-database: [\n---\nText\n`],
    ['Zeile unter dem Kopf-Ende', () => `---\n${LANG}---\u00a0\ndb-database:\n---\nText\n`],
    ['lange erste Zeile', () => `---${'x'.repeat(33 * MB)}\ndb-database:\n---\nText\n`],
  ])('langer Dateikopf in einem gewöhnlichen Dokument: %s', async (_name, baue) => {
    const b = await oeffne();
    const notiz = schreibe(b.wurzel, 'Notiz.md', 'Text\n');
    expect(await b.speichere(notiz, baue())).toMatchObject({
      ok: false,
      code: 'defineNichtErlaubt',
    });
    expect(fs.readFileSync(notiz, 'utf8')).toBe('Text\n');
    await pruefeRegeln(b);
  });

  it('langer Dateikopf in einem gewöhnlichen Dokument: Entfernen der Kennzeichnung', async () => {
    const b = await oeffne();
    const text = `---\n${LANG}notiz: |\n  db-table:\n    x: 1\n---\nText\n`;
    const notiz = schreibe(b.wurzel, 'Notiz.md', text);
    expect(backlinks.trageDateienNach(b.wurzel, [notiz])).toBe(true);
    expect(await b.speichere(notiz, 'Text\n')).toMatchObject({
      ok: false,
      code: 'defineNichtErlaubt',
    });
    expect(fs.readFileSync(notiz, 'utf8') === text).toBe(true);
  });

  it('Gegenprobe: ein gewöhnliches Dokument mit langem Dateikopf bleibt frei', async () => {
    const b = await oeffne();
    const notiz = schreibe(b.wurzel, 'Notiz.md', 'Text\n');
    const text = `---\n${LANG}title: Notiz\n---\nText\n`;
    expect((await b.speichere(notiz, text)).ok).toBe(true);
    // Eine solche Zeile im Rumpf und ein Text ohne Kopf-Ende kennzeichnen nichts.
    expect(zeilenMarken(`${text}db-database:\n`)).toEqual([]);
    expect(zeilenMarken(`---\n${rumpf(33)}db-database:\n`)).toEqual([]);
    await pruefeRegeln(b);
  });

  it.each([
    ['Steckbrief', 'd'],
    ['Tabelle', 'l'],
  ])('Kopf knapp unter der Grenze, %s: Index und Speichern stimmen überein', async (_n, datei) => {
    const b = await oeffne();
    const vorher = ersatzZeichen(fs.readFileSync(b[datei], 'utf8'));
    const knapp = mitKopfNotizen(vorher, 31.9);
    expect(kopfUeberObergrenze(knapp)).toBe(false);
    expect((await b.speichere(b[datei], knapp)).ok).toBe(true);
    await pruefeRegeln(b);
  });

  it('Gegenprobe: Der eigene Zählerstand der Anwendung passt über die Grenze des Speicherns', () => {
    // Der Abstand zwischen beiden Grenzen: Was das Speichern annimmt, wertet der
    // Index auch dann noch ganz aus, wenn die Anwendung danach wenige Zeichen ergänzt.
    const rahmen = (n) => `---\n#${'n'.repeat(n)}\n---\nText\n`;
    const passt = (n) => !kopfUeberObergrenze(rahmen(n));
    let von = 0;
    let bis = 33 * MB;
    while (bis - von > 1) {
      const mitte = Math.floor((von + bis) / 2);
      if (passt(mitte)) von = mitte;
      else bis = mitte;
    }
    expect(32 * MB - von).toBeGreaterThan(1024);
    expect(32 * MB - von).toBeLessThan(MB);
    // Gezählt werden Bytes, nicht Zeichen, und die Byte-Order-Mark zählt mit.
    expect(kopfUeberObergrenze(`---\n#${'ä'.repeat(17 * MB)}\n---\n`)).toBe(true);
    expect(kopfUeberObergrenze(`\uFEFF${rahmen(von)}`)).toBe(true);
    // Ein langer Text unter dem Kopf und ein Text ohne Kopf-Ende zählen nicht.
    expect(kopfUeberObergrenze(LIBRARY + rumpf(33))).toBe(false);
    expect(zeilenMarken(`---\n${rumpf(33)}`)).toEqual([]);
  });

  it('Gegenprobe: Mit dem Recht zum Definieren ist auch ein langer Dateikopf erlaubt', async () => {
    const b = await oeffne({ steckbrief: STECKBRIEF.replace('anna: gast', 'anna: chef') });
    const gross = mitKopfNotizen(fs.readFileSync(b.d, 'utf8'), 33);
    expect((await b.speichere(b.d, gross)).ok).toBe(true);
    expect(await b.rolle()).toBe('chef');
  });

  it('eine Abfrage findet die Datensätze einer großen Tabelle', async () => {
    const b = await oeffne({ library: LIBRARY + rumpf(10.2) });
    const { resultSet } = backlinks.frontmatterQueryFor(
      b.d,
      'LIST RECORDS FROM "Library"',
      undefined,
      b.wurzel,
      'de-DE',
    );
    expect(resultSet.state.queryError).toBeNull();
    expect(resultSet.rows).toHaveLength(1);
  });

  it('Gegenprobe: ein großer Steckbrief lässt sich ändern', async () => {
    const b = await oeffne({ steckbrief: STECKBRIEF.replace('anna: gast', 'anna: chef') });
    const gross = fs.readFileSync(b.d, 'utf8') + rumpf(10.2);
    expect((await b.speichere(b.d, gross)).ok).toBe(true);
    expect(await b.rolle()).toBe('chef');
    const geaendert = gross.replace('Library: [update]', 'Library: [create]');
    expect((await b.speichere(b.d, geaendert)).ok).toBe(true);
    expect(fs.readFileSync(b.d, 'utf8')).toContain('Library: [create]');
  });

  it('ein großes Dokument mit Trennlinie oben ist keine Datenbank-Datei', async () => {
    const b = await oeffne({ steckbrief: STECKBRIEF.replace('anna: gast', 'anna: chef') });
    const lang = schreibe(b.wurzel, 'Lang.md', `---\n${rumpf(33)}`);
    expect(backlinks.trageDateienNach(b.wurzel, [lang])).toBe(true);
    expect(await b.rolle()).toBe('chef');
    expect(indexes.get(b.wurzel).dbKindsPerFile.has(lang)).toBe(false);
  });

  it('ein großes Dokument ohne Datenbank-Angaben ist keine Datenbank-Datei', async () => {
    const b = await oeffne({ steckbrief: STECKBRIEF.replace('anna: gast', 'anna: chef') });
    const notiz = schreibe(b.wurzel, 'Notiz.md', `---\ntitle: Notiz\n---\n${rumpf(10.2)}`);
    expect(backlinks.trageDateienNach(b.wurzel, [notiz])).toBe(true);
    expect(await b.rolle()).toBe('chef');
    expect(indexes.get(b.wurzel).dbKindsPerFile.has(notiz)).toBe(false);
  });
});

// --- Der Zwischenspeicher -----------------------------------------------------------------

describe('Zwischenspeicher des Index', () => {
  // Ein Eintrag ohne Marke zu einer unveränderten Datei.
  function zwischenspeicherOhneMarke(wurzel, namen, version) {
    const container = emptyCacheContainer();
    container.schemaVersion = version;
    for (const name of namen) {
      const st = fs.statSync(path.join(wurzel, name));
      container.linkIndex.files[name] = {
        mtimeMs: st.mtimeMs,
        size: st.size,
        hash: '',
        parsed: { hits: [], aliases: [], headings: [], blockIds: [], tags: [], dbKinds: [] },
      };
    }
    fs.writeFileSync(
      path.join(wurzel, MDDA_CACHE_FILENAME),
      serializeCacheContainer(container),
      'utf8',
    );
  }

  it('ein Eintrag aus Stand 14 wird neu gelesen', async () => {
    // Bewusst als Zahl, nicht aus der Konstante.
    const VEROEFFENTLICHT = 14;
    expect(MDDA_CACHE_SCHEMA_VERSION).toBeGreaterThan(VEROEFFENTLICHT);
    const wurzel = neuerOrdner();
    const d = schreibe(wurzel, 'Datenbank.md', STECKBRIEF + rumpf(10.2));
    const l = schreibe(wurzel, 'Library.md', LIBRARY + rumpf(10.2));
    const a = schreibe(wurzel, 'Ausleihe.md', AUSLEIHE);
    zwischenspeicherOhneMarke(wurzel, ['Datenbank.md', 'Library.md'], VEROEFFENTLICHT);
    await warteAufIndex(wurzel, l);
    await pruefeRegeln({ wurzel, d, l, a, ...regeln(wurzel) });
  });

  it('die Marke einer großen Datei übersteht den eigenen Zwischenspeicher', async () => {
    const b = await oeffne({ steckbrief: STECKBRIEF + rumpf(10.2) });
    await baueIndexAb();
    const gespeichert = JSON.parse(
      fs.readFileSync(path.join(b.wurzel, MDDA_CACHE_FILENAME), 'utf8'),
    );
    expect(gespeichert.linkIndex.files['Datenbank.md'].parsed.dbKinds).toEqual(['database']);
    await warteAufIndex(b.wurzel, b.l);
    await pruefeRegeln({ ...b, ...regeln(b.wurzel) });
  });
});
