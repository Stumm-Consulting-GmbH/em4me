// @vitest-environment jsdom
// 4T-003206 (Bündel 3E-000494): Datenbank-Masken verbergen private Kommentare in
// Feld-Werten.
//
// Ein Feld-Wert im Datensatz-Block darf einen privaten Kommentar tragen
// (`Anna Muster %%notiz%%`). Die Tabellen-Anzeige des Dokuments verbirgt ihn;
// Einzel-Maske, Listen-Maske, Abfrage und Dashboard sollen dasselbe tun und Wert
// und Befund am sichtbaren Text auslegen. Gespeichert bleibt der Rohtext samt
// Kommentar. Ausgenommen sind Karteikarten: Ihr Wert steht im Kopf-Block, und
// dort ist `%%` Text.
//
// Die Fälle (a) bis (h) sind die Prüffälle der Aufgabe, dazu die drei
// Zusatzfälle der Entscheidung (Pflicht-Feld nur mit Kommentar, mehrzeiliger
// Wert, Code im Wert) und die Fälle S1 bis S4 der Steuerung (Speichern,
// Pflicht, Abfrage mit Zahl, Dashboard).
//
// **Gemessen wird an den echten Erzeugern:** Die Zellen der Maske entstehen über
// den Parser des Datensatz-Blocks (`parseRecordBlock`, `zellenNachFeldern`) und
// über den Kanal der Einzel-Maske (`liesDatensatz`), die Werte der Abfrage über
// `frontmatterQueryFor` auf einem Wegwerf-Bereich (Muster
// `perspective-query-records.test.js`).
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import de from '../../src/i18n/de.json';

const renderMarkdown = vi.fn((text) => `<p>${text}</p>`);
vi.mock('../../src/renderer/modules/app/api.js', () => ({
  api: { renderMarkdown: (...args) => renderMarkdown(...args) },
}));
vi.mock('../../src/renderer/modules/render-mermaid.js', () => ({
  applyTeilbaumSchritte: () => {},
}));

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

const i18n = await import('../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const { baueFeldElement, zellTextAusEingabe, steuerArt, MODUS_LESEN, MODUS_BEARBEITEN } =
  await import('../../src/renderer/modules/database/masken-felder.js');
const { zeichneZellen } = await import('../../src/renderer/modules/database/listen-zellen.js');
const { zeichneKoerper } = await import('../../src/renderer/modules/database/masken-koerper.js');
const { zerlegeMaskenKoerper } = await import('../../src/shared/database/form-body.js');

const require = createRequire(import.meta.url);
const {
  parseRecordBlock,
  zellenNachFeldern,
} = require('../../src/shared/database/record-block.js');
const zs = require('../../src/shared/database/zell-sichtbar.js');
const {
  setzeCodeFrage,
  meldeZerlegerAn,
} = require('../../src/shared/markdown/plugins/comments.js');
const {
  pruefeWerte,
  feldKarte,
  LAGEN,
  ART_AENDERN,
  ART_ANLEGEN,
} = require('../../src/main/database/record-auftrag-pruefung.js');
const { pruefePflichtAmErgebnis } = require('../../src/main/database/record-auftrag-plan.js');
const { schreibeDatensaetze } = require('../../src/shared/database/record-write.js');
const { liesDatensatz } = require('../../src/main/database/datensatz-auskunft.js');
const { liesDatensatzListe } = require('../../src/main/database/datensatz-liste.js');
const { setzeKommentarRegel } = require('../../src/main/index/index-kommentare.js');
const {
  backlinksFor,
  frontmatterQueryFor,
  releaseRoot,
  rootForActiveFile,
} = require('../../src/main/backlinks.js');
const { clearAllBufferOverlays } = require('../../src/main/index/overlay.js');
const { vergissAlleDefinitionen } = require('../../src/main/index/datensatz-erfassung.js');
const { clearCaches } = require('../../src/main/index/record-table-read.js');

// --- Fixtures -----------------------------------------------------------------

const FELDER = [
  { name: 'Name', type: 'string', required: true },
  { name: 'Menge', type: 'number' },
  { name: 'Aktiv', type: 'boolean' },
  { name: 'Notiz', type: 'multiline' },
];

// Ein Datensatz-Block mit einem Datensatz; `zellen` in Feld-Reihenfolge.
function block(zellen) {
  return ['|- id="r-00001"', ...zellen.map((z) => `| ${z}`)].join('\n');
}

// Die Zellen der Maske aus dem echten Parser, in der Gestalt der Kanal-Antwort.
function zellenAus(zellen, felder = FELDER) {
  const { records } = parseRecordBlock(block(zellen), felder);
  return zellenNachFeldern(records[0], felder);
}

function zelleVon(zellen, name) {
  return zellen.find((z) => z.name === name);
}

function wertIn(element) {
  return element.querySelector('.db-form-value').textContent;
}

function steuerIn(element) {
  return element.querySelector('.db-form-input');
}

// --- Wegwerf-Bereich für Kanal und Abfrage ------------------------------------

const openRoots = new Set();
let tmpDirs = [];

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

const KUNDEN = [
  '---',
  'db-table:',
  '  lastId: 2',
  '  fields:',
  '    - name: Name',
  '      type: string',
  '      required: true',
  '    - name: Menge',
  '      type: number',
  '    - name: Aktiv',
  '      type: boolean',
  '  key: Name',
  '  display: Name',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Anna Muster %%GEHEIM-NAME%%',
  '| 12 %%GEHEIM-ZAHL%%',
  '| x %%GEHEIM-HAKEN%%',
  '|- id="r-00002"',
  '| Beat Beispiel',
  '| 3',
  '|',
  '```',
  '',
].join('\n');

const AUTOREN = [
  '---',
  'db-table:',
  '  storage: cards',
  '  fields:',
  '    - name: Name',
  '    - name: Ort',
  '  key: Name',
  '  lastId: 1',
  '---',
  '',
  'Je Autor eine Karteikarte in diesem Ordner.',
  '',
].join('\n');

const ADA = [
  '---',
  'db-record: r-00001',
  'Name: Ada Lovelace',
  'Ort: London %%GEHEIM-KARTE%%',
  '---',
  '',
  'Freier Text über Ada.',
  '',
].join('\n');

async function indexFor(activeFile) {
  let result = backlinksFor(activeFile);
  openRoots.add(rootForActiveFile(activeFile));
  for (let i = 0; i < 500 && result.status === 'indexing'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    result = backlinksFor(activeFile);
  }
  expect(result.status).toBe('ready');
  return rootForActiveFile(activeFile);
}

async function bereich() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-mpk-'));
  tmpDirs.push(dir);
  write(dir, 'Datenbank.md', '---\ndb-database:\n  name: Mini-CRM\n---\n\nBeschreibung.\n');
  const kunden = write(dir, 'Kunden.md', KUNDEN);
  const autoren = write(dir, 'Autoren/Autoren.md', AUTOREN);
  write(dir, 'Autoren/Ada.md', ADA);
  const abfragen = write(dir, 'Abfragen.md', '---\nminpages: 500\n---\n# Abfragen\n');
  const root = await indexFor(abfragen);
  return { dir, root, kunden, autoren, abfragen };
}

function menge(b, abfrage, werte) {
  const payload = frontmatterQueryFor(
    b.abfragen,
    abfrage,
    undefined,
    undefined,
    'de-DE',
    null,
    werte,
  );
  expect(payload.resultSet.state.queryError, abfrage).toBeNull();
  return payload.resultSet;
}

afterEach(() => {
  clearAllBufferOverlays();
  vergissAlleDefinitionen();
  clearCaches();
  setzeKommentarRegel([]);
  vi.useFakeTimers();
  for (const root of openRoots) releaseRoot(root);
  vi.advanceTimersByTime(61_000);
  vi.useRealTimers();
  openRoots.clear();
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  tmpDirs = [];
});

// --- (a) Einzel-Maske lesend --------------------------------------------------

describe('(a) Einzel-Maske lesend zeigt den Wert ohne Kommentar', () => {
  it('Text-Feld und Zahl-Feld lesend, ohne Marker und ohne Kommentar-Text', () => {
    const zellen = zellenAus(['Anna Muster %%notiz%%', '12 %%geheim%%', 'x', '']);
    const name = baueFeldElement({
      feld: FELDER[0],
      zelle: zelleVon(zellen, 'Name'),
      modus: MODUS_LESEN,
      kommentare: true,
    });
    expect(wertIn(name)).toBe('Anna Muster');
    const zahl = baueFeldElement({
      feld: FELDER[1],
      zelle: zelleVon(zellen, 'Menge'),
      modus: MODUS_LESEN,
      kommentare: true,
    });
    expect(wertIn(zahl)).toBe('12');
    expect(zahl.classList).not.toContain('db-form-marked');
  });
});

// --- (b) Wert und Befund aus dem sichtbaren Text --------------------------------

describe('(b) Der Parser legt den Wert am sichtbaren Text aus', () => {
  it('Zahl mit Kommentar: Wert 12, kein Befund, sichtbarer Text «12»', () => {
    const zellen = zellenAus(['Anna', '12 %%notiz%%', '', '']);
    const menge = zelleVon(zellen, 'Menge');
    expect(menge.value).toBe(12);
    expect(menge.error).toBeNull();
    expect(menge.sichtbar).toBe('12');
    // Der Rohtext bleibt der Text der Datei.
    expect(menge.text).toBe('12 %%notiz%%');
  });
});

// --- (c) Bearbeiten zeigt den Rohtext -----------------------------------------

describe('(c) Im Bearbeiten steht der Rohtext samt Kommentar in der Eingabe', () => {
  it('Text-Feld: der Kommentar bleibt in der Eingabe und kommt unverändert zurück', () => {
    const zellen = zellenAus(['Anna %%geheim%%', '', '', '']);
    const element = baueFeldElement({
      feld: FELDER[0],
      zelle: zelleVon(zellen, 'Name'),
      modus: MODUS_BEARBEITEN,
      kommentare: true,
    });
    expect(steuerIn(element).value).toBe('Anna %%geheim%%');
    expect(zellTextAusEingabe(FELDER[0], element)).toBe('Anna %%geheim%%');
  });

  it('Zahl mit Kommentar: einfache Text-Eingabe mit dem Rohtext, wie im Gitter', () => {
    const zellen = zellenAus(['Anna', '12 %%geheim%%', '', '']);
    const element = baueFeldElement({
      feld: FELDER[1],
      zelle: zelleVon(zellen, 'Menge'),
      modus: MODUS_BEARBEITEN,
      kommentare: true,
    });
    expect(steuerIn(element).dataset.formControl).toBe('text');
    expect(steuerIn(element).value).toBe('12 %%geheim%%');
  });
});

// --- (c), (d) Schreib-Schnittstelle -------------------------------------------

describe('(c), (d) Die Schreib-Schnittstelle prüft den sichtbaren Text', () => {
  const tabellen = new Map([
    ['Kunden', { fields: FELDER, karte: feldKarte(FELDER), definition: { fields: FELDER } }],
  ]);
  const aendern = (werte) => ({
    art: ART_AENDERN,
    position: 0,
    tabelle: 'Kunden',
    id: 'r-00001',
    werte,
    erwartet: {},
  });

  it('(c) nimmt eine Zahl mit Kommentar an', () => {
    expect(pruefeWerte([aendern({ Menge: '42 %%x%%' })], tabellen)).toEqual([]);
  });

  it('(d) nimmt einen geänderten sichtbaren Teil mit unverändertem Kommentar an', () => {
    expect(pruefeWerte([aendern({ Menge: '43 %%x%%', Aktiv: 'x %%k%%' })], tabellen)).toEqual([]);
  });

  it('(d) weist einen sichtbaren Typ-Fehler weiter ab', () => {
    const befunde = pruefeWerte([aendern({ Menge: 'viele %%x%%' })], tabellen);
    expect(befunde.map((b) => b.code)).toEqual([LAGEN.typVerletzt]);
  });
});

// --- (e) Häkchen -------------------------------------------------------------

describe('(e) Das Häkchen behält den Kommentar beim Umschalten', () => {
  it('umgeschalteterHaken: ohne Kommentar x oder leer, mit Kommentar bleibt er', () => {
    expect(zs.umgeschalteterHaken('', true)).toBe('x');
    expect(zs.umgeschalteterHaken('x', false)).toBe('');
    expect(zs.umgeschalteterHaken('x %%k%%', false)).toBe('%%k%%');
    expect(zs.umgeschalteterHaken('%%k%%', true)).toBe('x %%k%%');
  });

  it('Maske: Häkchen gesetzt, Abwählen liefert den Kommentar ohne x', () => {
    const zellen = zellenAus(['Anna', '', 'x %%k%%', '']);
    const gemeldet = [];
    const element = baueFeldElement({
      feld: FELDER[2],
      zelle: zelleVon(zellen, 'Aktiv'),
      modus: MODUS_BEARBEITEN,
      kommentare: true,
      beiAenderung: (name, text) => gemeldet.push([name, text]),
    });
    const haken = steuerIn(element);
    expect(haken.type).toBe('checkbox');
    expect(haken.checked).toBe(true);
    haken.checked = false;
    haken.dispatchEvent(new Event('change'));
    expect(gemeldet.at(-1)).toEqual(['Aktiv', '%%k%%']);
    haken.checked = true;
    haken.dispatchEvent(new Event('change'));
    expect(gemeldet.at(-1)).toEqual(['Aktiv', 'x %%k%%']);
    expect(zellTextAusEingabe(FELDER[2], element, 'x %%k%%')).toBe('x %%k%%');
    // Der Kommentar steht in keinem Attribut des Elements.
    expect(element.outerHTML).not.toContain('%%k%%');
  });
});

// --- (f) Listen-Maske, Wert-Platzhalter, Abfrage -------------------------------

function zeilenZustand(zellen, gesperrt) {
  const tr = document.createElement('tr');
  for (const feld of FELDER) {
    const td = document.createElement('td');
    td.dataset.dbListField = feld.name;
    td.textContent = 'lesend';
    tr.appendChild(td);
  }
  return {
    tr,
    felder: FELDER,
    daten: { zellen, gesperrteFelder: gesperrt, karteikarte: false },
    lesend: new Map(),
    entwurf: Object.fromEntries(zellen.map((z) => [z.name, z.text])),
    verweise: { optionen: () => ({}) },
    befunde: null,
  };
}

describe('(f) Listen-Maske, Wert-Platzhalter und Lese-Stufe zeigen den sichtbaren Text', () => {
  it('Listen-Zeile in Bearbeitung: ein gesperrtes Feld zeigt den Wert ohne Kommentar', () => {
    const zellen = zellenAus(['Anna Muster %%notiz%%', '12 %%geheim%%', '', '']);
    const zustand = zeilenZustand(zellen, ['Name']);
    zeichneZellen(zustand, true, 'de');
    const name = zustand.tr.querySelector('[data-field="Name"]');
    expect(wertIn(name)).toBe('Anna Muster');
  });

  it('Wert-Platzhalter rechnet mit dem sichtbaren Text', () => {
    const felder = [FELDER[0], FELDER[1]];
    const zellen = zellenAus(['Anna', '12 %%geheim%%'], felder);
    const daten = {
      status: 'ready',
      fields: felder,
      zellen,
      editable: null,
      karteikarte: false,
      koerper: zerlegeMaskenKoerper('{{value:menge * 2}}', felder),
    };
    const seite = { tabellenPfad: 'C:/B/Kunden.md', modus: MODUS_LESEN, entwurf: null };
    const wurzel = document.createElement('div');
    zeichneKoerper(wurzel, daten, { seite, verweise: { optionen: () => ({}) }, sprache: 'de' });
    expect(wurzel.querySelector('.db-form-computed').textContent).toBe('24');
  });

  it('Lese-Stufe: getypter Wert und Anzeige-Form ohne Kommentar (S3)', async () => {
    const b = await bereich();
    const rs = menge(b, 'TABLE RECORDS Name, Menge, Aktiv FROM "Kunden" SORT record.id');
    const zeile = rs.rows.find((r) => r.origin.id === 'r-00001');
    expect(zeile.values).toEqual(['Anna Muster', 12, true]);
    expect(JSON.stringify(rs)).not.toContain('GEHEIM');
    // Die Zahl mit Kommentar trägt eine Bedingung wie jede Zahl.
    const treffer = menge(b, 'LIST RECORDS FROM "Kunden" WHERE Menge > 10');
    expect(treffer.rows.map((r) => r.origin.id)).toEqual(['r-00001']);
  });

  it('Kanal der Einzel-Maske: Zellen tragen den sichtbaren Text, Erwartung den Rohtext', async () => {
    const b = await bereich();
    const antwort = await liesDatensatz({
      fsp: fs.promises,
      wurzel: b.dir,
      tabelle: 'Kunden.md',
      kennung: 'r-00001',
    });
    expect(antwort.status).toBe('ready');
    expect(antwort.karteikarte).toBe(false);
    const name = zelleVon(antwort.zellen, 'Name');
    expect(name.sichtbar).toBe('Anna Muster');
    expect(name.text).toBe('Anna Muster %%GEHEIM-NAME%%');
    expect(zelleVon(antwort.zellen, 'Menge').value).toBe(12);
    expect(antwort.erwartet.Menge).toBe('12 %%GEHEIM-ZAHL%%');
  });
});

describe('(c) Wertehilfe der Verweis-Felder', () => {
  it('zeigt die Anzeige-Form ohne Kommentar; der Schlüssel bleibt der Rohtext', async () => {
    const b = await bereich();
    const antwort = await liesDatensatzListe({
      fsp: fs.promises,
      wurzel: b.dir,
      sicht: { dbKindsPerFile: new Map([[b.kunden, ['table']]]) },
      tabelle: 'Kunden',
    });
    expect(antwort.status).toBe('ready');
    const anna = antwort.datensaetze.find((d) => d.kennung === 'r-00001');
    expect(anna.anzeige).toBe('Anna Muster');
    expect(anna.schluessel).toBe('Anna Muster %%GEHEIM-NAME%%');
  });
});

// --- (g) Karteikarte ---------------------------------------------------------

describe('(g) Karteikarte: `%%` im Kopf-Block bleibt Text', () => {
  it('Abfrage und Kanal liefern den Wert unverändert', async () => {
    const b = await bereich();
    const rs = menge(b, 'TABLE RECORDS Ort FROM "Autoren"');
    expect(rs.rows.map((r) => r.values[0])).toEqual(['London %%GEHEIM-KARTE%%']);
    const antwort = await liesDatensatz({
      fsp: fs.promises,
      wurzel: b.dir,
      tabelle: 'Autoren/Autoren.md',
      kennung: 'r-00001',
    });
    expect(antwort.status).toBe('ready');
    expect(antwort.karteikarte).toBe(true);
    const ort = zelleVon(antwort.zellen, 'Ort');
    expect(ort.text).toBe('London %%GEHEIM-KARTE%%');
    const element = baueFeldElement({
      feld: { name: 'Ort', type: 'string' },
      zelle: ort,
      modus: MODUS_LESEN,
      kommentare: antwort.karteikarte !== true,
    });
    expect(wertIn(element)).toBe('London %%GEHEIM-KARTE%%');
  });
});

// --- (h) Erweiterung «Private Kommentare» abgeschaltet --------------------------

describe('(h) Mit abgeschalteter Erweiterung «Private Kommentare» bleibt der Kommentar verborgen', () => {
  it('Maske und Lese-Stufe wie eingeschaltet', async () => {
    setzeKommentarRegel(['comments']);
    const zellen = zellenAus(['Anna Muster %%notiz%%', '12 %%geheim%%', '', '']);
    const name = baueFeldElement({
      feld: FELDER[0],
      zelle: zelleVon(zellen, 'Name'),
      modus: MODUS_LESEN,
      kommentare: true,
    });
    expect(wertIn(name)).toBe('Anna Muster');
    const b = await bereich();
    const rs = menge(b, 'TABLE RECORDS Name, Menge FROM "Kunden" SORT record.id');
    expect(rs.rows[0].values).toEqual(['Anna Muster', 12]);
  });
});

// --- Zusatzfälle der Entscheidung --------------------------------------------

describe('Zusatzfälle der Entscheidung', () => {
  it('Pflicht-Feld nur mit Kommentar gilt als leer (E6, S2)', () => {
    const zellen = zellenAus(['%%nur notiz%%', '', '', '']);
    const name = zelleVon(zellen, 'Name');
    expect(name.error).toBe('required');
    expect(name.sichtbar).toBe('');
    const element = baueFeldElement({
      feld: FELDER[0],
      zelle: name,
      modus: MODUS_LESEN,
      kommentare: true,
    });
    expect(element.classList).toContain('db-form-marked');
    expect(wertIn(element)).toBe('');
  });

  it('Schreib-Schnittstelle: ein Pflicht-Feld nur mit Kommentar fehlt (S2)', () => {
    const tabellen = new Map([
      ['Kunden', { fields: FELDER, karte: feldKarte(FELDER), definition: { fields: FELDER } }],
    ]);
    const anlegen = {
      art: ART_ANLEGEN,
      position: 0,
      tabelle: 'Kunden',
      id: null,
      werte: { Name: '%%nur notiz%%' },
      erwartet: {},
    };
    expect(pruefeWerte([anlegen], tabellen).map((b) => b.code)).toEqual([LAGEN.pflichtFehlt]);
  });

  it('Pflicht am Ergebnis: ein gespeicherter Wert nur aus Kommentar fehlt (S2)', () => {
    const { records } = parseRecordBlock(block(['%%nur notiz%%', '1', '', '']), FELDER);
    const schritt = (definition) => ({
      anweisung: { art: ART_AENDERN, position: 0, tabelle: 'Kunden', werte: { Menge: '2' } },
      bestand: {
        karte: feldKarte(FELDER),
        fields: FELDER,
        definition,
        dateien: [{ pfad: 'Kunden.md', records: new Map([['r-00001', records[0]]]) }],
      },
      pfad: 'Kunden.md',
      id: 'r-00001',
      fehlt: false,
    });
    const blockLagen = pruefePflichtAmErgebnis([schritt({ fields: FELDER })]);
    expect(blockLagen.map((b) => b.code)).toEqual([LAGEN.pflichtFehlt]);
    // In einer Karteikarte ist `%%` Text, der Wert also gesetzt.
    const karteiLagen = pruefePflichtAmErgebnis([schritt({ fields: FELDER, storage: 'cards' })]);
    expect(karteiLagen).toEqual([]);
  });

  it('Mehrzeiliger Wert: Zeilen nur aus Kommentar entfallen, ohne Kommentar bleibt alles (E4)', () => {
    expect(zs.sichtbarerZellText('Zeile 1\n%%k%%\nZeile 3')).toBe('Zeile 1\nZeile 3');
    expect(zs.sichtbarerZellText('a\n\nb ')).toBe('a\n\nb ');
    expect(zs.sichtbarerZellText('a %%k%%\nb')).toBe('a \nb');
    const zellen = zellenAus(['Anna', '', '', 'Zeile 1\n%%k%%\nZeile 3']);
    const element = baueFeldElement({
      feld: FELDER[3],
      zelle: zelleVon(zellen, 'Notiz'),
      modus: MODUS_LESEN,
      kommentare: true,
    });
    expect(wertIn(element)).toBe('Zeile 1\nZeile 3');
  });

  it('Code im Wert: ohne Zerleger die sichere Seite, mit Zerleger bleibt Code sichtbar', () => {
    const text = 'a `%%c%%` b';
    setzeCodeFrage(null, null);
    expect(zs.sichtbarerZellText(text)).toBe('a `');
    const md = require('../../src/shared/markdown/markdown.js');
    meldeZerlegerAn(md.md, md.mdPortable);
    expect(zs.sichtbarerZellText(text)).toBe(text);
    expect(zs.hatKommentar(text)).toBe(false);
  });
});

// --- S1, S4 ------------------------------------------------------------------

describe('S1 und S4 der Steuerung', () => {
  it('S1: Speichern schreibt den Rohtext samt Kommentar in die Datei', () => {
    const zellen = zellenAus(['Anna %%geheim%%', '12 %%zahl%%', 'x %%k%%', '']);
    const texte = FELDER.map((feld) => {
      const element = baueFeldElement({
        feld,
        zelle: zelleVon(zellen, feld.name),
        modus: MODUS_BEARBEITEN,
        kommentare: true,
      });
      return zellTextAusEingabe(feld, element, zelleVon(zellen, feld.name).text);
    });
    expect(texte.slice(0, 3)).toEqual(['Anna %%geheim%%', '12 %%zahl%%', 'x %%k%%']);
    // Eine Kopf-Datei mit Definition, wie sie der Schreibweg erwartet.
    const datei = [
      '---',
      'db-table:',
      '  lastId: 1',
      '  fields:',
      ...FELDER.flatMap((f) => [`    - name: ${f.name}`, `      type: ${f.type}`]),
      '---',
      '',
      '```perspective-records',
      block(['Anna', '1', '', '']),
      '```',
      '',
    ].join('\n');
    const { ok, text } = schreibeDatensaetze(datei, FELDER, [
      { art: ART_AENDERN, id: 'r-00001', zellen: texte },
    ]);
    expect(ok).toBe(true);
    expect(text).toContain('| Anna %%geheim%%');
    expect(text).toContain('| 12 %%zahl%%');
    expect(text).toContain('| x %%k%%');
  });

  it('S4: Der Abfrage-Kanal des Dashboards liefert die Werte ohne Kommentar', async () => {
    const b = await bereich();
    // Aufruf in der Form des Kanals `frontmatterQuery:run` mit Filter-Werten.
    const rs = menge(b, 'TABLE RECORDS WITHOUT ID Name, Menge FROM "Kunden" SORT record.id', {
      typ: null,
    });
    expect(rs.rows.map((r) => r.values)).toEqual([
      ['Anna Muster', 12],
      ['Beat Beispiel', 3],
    ]);
  });

  it('steuerArt: Wahrheitswert mit Kommentar bleibt Häkchen, Zahl wird Text', () => {
    expect(steuerArt(FELDER[2], 'x %%k%%', true)).toBe('checkbox');
    expect(steuerArt(FELDER[1], '12 %%k%%', true)).toBe('text');
    expect(steuerArt(FELDER[1], '12', true)).toBe('number');
  });
});

describe('Bedingungen der Maske sehen den sichtbaren Text (Zweitblick Runde 2, Bündel 3E-000494)', () => {
  it('Bearbeitbarkeit und Feld-Sperre werten den Status ohne Kommentar aus', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-mpk-regel-'));
    tmpDirs.push(dir);
    write(
      dir,
      'Belege.md',
      [
        '---',
        'db-table:',
        '  lastId: 2',
        '  fields:',
        '    - name: Nummer',
        '      type: string',
        '    - name: Status',
        '      type: string',
        '    - name: Betrag',
        '      type: number',
        `      editable: 'status = "offen"'`,
        `  editable: 'status != "gebucht"'`,
        '---',
        '',
        '```perspective-records',
        '|- id="r-00001"',
        '| B-1',
        '| gebucht %%Rückfrage an Anna%%',
        '| 40',
        '|- id="r-00002"',
        '| B-2',
        '| offen %%prüfen%%',
        '| 50',
        '```',
        '',
      ].join('\n'),
    );
    const antwort = await liesDatensatz({
      fsp: fs.promises,
      wurzel: dir,
      tabelle: 'Belege.md',
      kennung: 'r-00001',
    });
    expect(antwort.status).toBe('ready');
    expect(antwort.editable.erfuellt).toBe(false);
    expect(antwort.gesperrteFelder).toEqual(['Betrag']);
    // Am Rohtext «offen %%prüfen%%» wäre das Feld gesperrt.
    const offen = await liesDatensatz({
      fsp: fs.promises,
      wurzel: dir,
      tabelle: 'Belege.md',
      kennung: 'r-00002',
    });
    expect(offen.status).toBe('ready');
    expect(offen.editable.erfuellt).toBe(true);
    expect(offen.gesperrteFelder).toEqual([]);
  });
});
