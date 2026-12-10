// 4T-003046 (Story 4S-000127, AK10): Die Bereichssuche lässt privaten
// Kommentar-Text aus, in jedem Arbeitsmodus (Entscheidung der Steuerung vom
// 2026-12-03 zu Frage 2, Option A). Geprüft an einem echten Bereichs-Ordner,
// mit echtem Suchlauf und, für «Ersetzen im Bereich», mit der echten
// Ersetzen-Strecke.
//
// Die Arbeitsmodi unterscheiden sich für private Kommentare allein im Schalter
// der Erweiterung «Private Kommentare» (im Modus «Einsteiger» aus). Er wird
// hier über `setzeKommentarRegel` gesetzt, wie beim Start und bei jedem
// Umlegen der Erweiterungen (ipc/settings-verteilung.js).
//
// Alle Module kommen über createRequire aus EINEM Modul-Graphen (Begründung im
// Kopf von area-replace.test.js).
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  sucheImBereich,
  gibBereichsVorratFrei,
  konfiguriereBereichsSuche,
} = require('../../src/main/area/area-search.js');
const { createAreaReplace } = require('../../src/main/area/area-replace.js');
const { createMddHistory } = require('../../src/main/documents/mdd-history.js');
const {
  setzeKommentarRegel,
  textMitGeleertenKommentaren,
} = require('../../src/main/index/index-kommentare.js');

// Das Prozentzeichen-Paar, aus einem Zeichen gebaut: Ein nacktes Paar in
// diesem Quelltext wäre ein Marker für jede Anzeige, die die Datei als
// Markdown liest.
const P = '%'.repeat(2);

let tmpDirs = [];

function makeRoot() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-kommentar-suche-')));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

async function suche(root, muster, optionen = {}) {
  return sucheImBereich(root, { muster, flags: 'gm', generation: 1, ...optionen });
}

// Die zwei Arbeitsmodi, soweit sie private Kommentare berühren.
const MODI = [
  ['Einsteiger (Erweiterung aus)', ['comments']],
  ['Fortgeschritten (Erweiterung an)', []],
];

afterEach(() => {
  gibBereichsVorratFrei();
  konfiguriereBereichsSuche({});
  setzeKommentarRegel([]);
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* Aufräumen ist bestes Bemühen */
    }
  }
  tmpDirs = [];
});

describe('Bereichssuche ohne private Kommentare (4T-003046)', () => {
  for (const [name, regel] of MODI) {
    it(`findet ein Wort nicht, das allein im Kommentar steht: ${name}`, async () => {
      setzeKommentarRegel(regel);
      const root = makeRoot();
      write(root, 'notiz.md', `# Titel\n\nSichtbar. ${P}Zebrawort geheim${P} Ende.\n`);
      const res = await suche(root, 'Zebrawort');
      expect(res.treffer).toHaveLength(0);
    });

    it(`findet ein Wort im Kommentar auch oberhalb des Speicher-Deckels nicht: ${name}`, async () => {
      setzeKommentarRegel(regel);
      konfiguriereBereichsSuche({ maxVorratBytes: 1 });
      const root = makeRoot();
      write(root, 'notiz.md', `Sichtbar. ${P}Zebrawort${P} Ende.\n`);
      const res = await suche(root, 'Zebrawort');
      expect(res.vorratModus).toBe('direkt');
      expect(res.treffer).toHaveLength(0);
    });
  }

  it('springt bei einem Treffer hinter einem Kommentar an die richtige Stelle', async () => {
    const root = makeRoot();
    const text = `Anfang ${P}geheimer Einschub${P} Ziel steht hier\n`;
    write(root, 'notiz.md', text);
    const res = await suche(root, 'Ziel');
    expect(res.treffer).toHaveLength(1);
    const t = res.treffer[0];
    expect(t.sprung.offset).toBe(text.indexOf('Ziel'));
    // Zeile und Spalte zählen ab null (search-scope.js).
    expect(t.sprung.zeile).toBe(0);
    expect(t.sprung.spalte).toBe(text.indexOf('Ziel'));
  });

  it('zeigt in der Textzeile neben dem Treffer keinen Kommentar-Text', async () => {
    const root = makeRoot();
    write(root, 'notiz.md', `Ziel vorn ${P}geheimer Einschub${P} und hinten\n`);
    const res = await suche(root, 'Ziel');
    expect(res.treffer).toHaveLength(1);
    expect(res.treffer[0].ausschnitt).not.toContain('geheim');
    expect(res.treffer[0].ausschnitt).not.toContain(P);
    expect(res.treffer[0].ausschnitt).toContain('und hinten');
  });

  it('lässt Text im Code und hinter einem maskierten Marker durchsuchbar, wie in der Ansicht', async () => {
    const root = makeRoot();
    write(
      root,
      'notiz.md',
      `Im Code \`${P}Codewort${P}\` bleibt es.\n\nMaskiert \\${P} Maskenwort bleibt es.\n`,
    );
    expect((await suche(root, 'Codewort')).treffer).toHaveLength(1);
    expect((await suche(root, 'Maskenwort')).treffer).toHaveLength(1);
  });

  it('folgt bei einem Marker ohne Partner der Ansicht: Der Rest des Dokuments ist privat', async () => {
    const root = makeRoot();
    write(root, 'notiz.md', `Davor sichtbar.\n\nEin ${P} ohne Partner, Restwort danach.\n`);
    expect((await suche(root, 'Davor')).treffer).toHaveLength(1);
    expect((await suche(root, 'Restwort')).treffer).toHaveLength(0);
  });

  it('lässt den Kopf-Block roh, wie Anzeige und Such-Index', async () => {
    const root = makeRoot();
    write(root, 'notiz.md', `---\ntitel: "${P}Kopfwort${P}"\n---\n\nText.\n`);
    expect((await suche(root, 'Kopfwort')).treffer).toHaveLength(1);
  });

  it('findet ein Wort nicht, das allein im Kommentar einer Datentabellen-Zelle steht', async () => {
    const root = makeRoot();
    write(
      root,
      'tabelle.md',
      '```perspective-datatable\n| A | B |\n|---|---|\n' +
        `| eins ${P}Zellenwort${P} | zwei |\n` +
        '```\n',
    );
    expect((await suche(root, 'Zellenwort')).treffer).toHaveLength(0);
    expect((await suche(root, 'zwei')).treffer).toHaveLength(1);
  });

  it('nimmt einen geänderten Editor-Stand der offenen Datei mit', async () => {
    const root = makeRoot();
    const pfad = write(root, 'notiz.md', 'Platte ohne Kommentar, Zebrawort.\n');
    expect((await suche(root, 'Zebrawort')).treffer).toHaveLength(1);
    const aktiv = { pfad, text: `Puffer ${P}Zebrawort${P} privat.\n` };
    expect((await suche(root, 'Zebrawort', { aktiv })).treffer).toHaveLength(0);
  });
});

// Die echte Historie mit abgeschalteter Historisierung, wie in
// area-replace.test.js (historieFuer), und die echte Ersetzen-Strecke.
async function ersetze(root, ziel, offsets, auftrag) {
  const historie = createMddHistory({
    getStore: () => ({
      get: (schluessel, vorgabe) => (schluessel === 'historyEnabled' ? false : vorgabe),
    }),
    areaOfWindow: () => ({ rootPath: root }),
    readAreaHistoryDefault: async () => undefined,
  });
  const { ersetzeImBereich } = createAreaReplace({
    resolveHistoryFor: historie.resolveHistoryFor,
    recordMddOnSave: historie.recordMddOnSave,
  });
  return ersetzeImBereich(root, { flags: 'gm', ...auftrag, dateien: [{ pfad: ziel, offsets }] });
}

// Sucht und ersetzt alle Treffer, wie «Alle ersetzen».
async function sucheUndErsetze(root, ziel, auftrag) {
  const ergebnis = await suche(root, auftrag.muster);
  const offsets = ergebnis.treffer.map((t) => t.sprung.offset);
  const antwort = await ersetze(root, ziel, offsets, auftrag);
  expect(antwort.fehlgeschlagen).toEqual([]);
  return fs.readFileSync(ziel, 'utf8');
}

describe('Ersetzen im Bereich und private Kommentare (4T-003046)', () => {
  it('lässt Text in privaten Kommentaren unverändert', async () => {
    const root = makeRoot();
    const ziel = write(root, 'notiz.md', `Notiz sichtbar ${P}Notiz privat${P} und Notiz am Ende\n`);
    const ergebnis = await suche(root, 'Notiz');
    const offsets = ergebnis.treffer.map((t) => t.sprung.offset);
    expect(offsets).toHaveLength(2);

    const antwort = await ersetze(root, ziel, offsets, { muster: 'Notiz', ersetzung: 'Merk' });
    expect(antwort.fehlgeschlagen).toEqual([]);
    expect(antwort.veraendert).toEqual([]);
    expect(antwort.geaendert).toEqual([{ pfad: ziel, anzahl: 2 }]);
    expect(fs.readFileSync(ziel, 'utf8')).toBe(
      `Merk sichtbar ${P}Notiz privat${P} und Merk am Ende\n`,
    );
  });
});

// Zweitblick und Sicherheits-Review zu 4T-003046, Runde 1: Ein Wort, das in
// einem Sonder-Block im Kommentar und sichtbar steht, und reguläre Ausdrücke,
// die am rohen Text über einen Kommentar hinwegreichten.
describe('Kommentar und gleiches sichtbares Wort, reguläre Ausdrücke (4T-003046)', () => {
  const tabelle = (zeile) => '```perspective-datatable\n| A | B |\n|---|---|\n' + zeile + '\n```\n';

  it('trifft in einer Datentabelle das sichtbare Wort, nicht das gleiche im Kommentar', async () => {
    const root = makeRoot();
    const text = tabelle(`| ${P}Preis vorläufig${P} Preis | 10 |`);
    write(root, 'tabelle.md', text);
    const res = await suche(root, 'Preis');
    expect(res.treffer).toHaveLength(1);
    expect(res.treffer[0].sprung.offset).toBe(text.lastIndexOf('Preis'));
  });

  it('ersetzt in einer Datentabelle das sichtbare Wort und lässt den Kommentar stehen', async () => {
    const root = makeRoot();
    const ziel = write(root, 'tabelle.md', tabelle(`| ${P}Preis vorläufig${P} Preis | 10 |`));
    expect(await sucheUndErsetze(root, ziel, { muster: 'Preis', ersetzung: 'Wert' })).toBe(
      tabelle(`| ${P}Preis vorläufig${P} Wert | 10 |`),
    );
  });

  it('wählt bei einem Kommentar aus der Vorzeile die Lesart, die den sichtbaren Text trägt', async () => {
    const root = makeRoot();
    const text = '```perspective-query\nFROM x ' + `${P}a\ngeheim${P} Preis` + '\n```\n';
    write(root, 'abfrage.md', text);
    expect((await suche(root, 'geheim')).treffer).toHaveLength(0);
    const res = await suche(root, 'Preis');
    expect(res.treffer).toHaveLength(1);
    expect(res.treffer[0].sprung.offset).toBe(text.lastIndexOf('Preis'));
  });

  it('ersetzt mit einem Ausdruck nur den gezeigten Treffer, nicht den Kommentar dahinter', async () => {
    const root = makeRoot();
    const ziel = write(root, 'notiz.md', `Wort${P}geheim${P} Ende\n`);
    const aus = await sucheUndErsetze(root, ziel, {
      muster: 'Wort\\S*',
      ersetzung: 'Begriff',
      regexModus: true,
    });
    expect(aus).toBe(`Begriff${P}geheim${P} Ende\n`);
  });

  it('lässt einen Kommentar stehen, über den ein Ausdruck hinwegreicht', async () => {
    const root = makeRoot();
    const ziel = write(root, 'notiz.md', `Preis 10 ${P}intern${P}\nNächste\n`);
    const aus = await sucheUndErsetze(root, ziel, {
      muster: 'Preis.*',
      ersetzung: 'X',
      regexModus: true,
    });
    expect(aus).toBe(`X${P}intern${P}\nNächste\n`);
  });

  it('setzt mit einem Rückverweis nur gezeigten Text ein, keinen Kommentar-Text', async () => {
    const root = makeRoot();
    const ziel = write(root, 'notiz.md', `Wort${P}geheim${P} Ende\n`);
    const aus = await sucheUndErsetze(root, ziel, {
      muster: 'Wort\\S*',
      ersetzung: '[$&]',
      regexModus: true,
    });
    expect(aus).toBe(`[Wort]${P}geheim${P} Ende\n`);
  });

  it('lässt einen Treffer stehen, der ganz im geleerten Kommentar liegt', async () => {
    const root = makeRoot();
    const text = `x${P}a  b${P}y\n`;
    const ziel = write(root, 'notiz.md', text);
    const aus = await sucheUndErsetze(root, ziel, {
      muster: ' +',
      ersetzung: '_',
      regexModus: true,
    });
    expect(aus).toBe(text);
  });
});

describe('Leeren der Kommentare: Länge und Zeilen bleiben', () => {
  const faelle = [
    `a ${P}x${P} b`,
    `mehr\n${P}zeile1\r\nzeile2${P} rest\n`,
    `Code \`${P}bleibt${P}\` und ${P}weg${P}`,
    '```perspective-query\nFROM x ' + `${P}geheim${P}` + '\n```\n',
    '```perspective-datatable\n| A | B |\n|---|---|\n' +
      `| eins ${P}geheim${P} | zwei |\n` +
      '```\n',
  ];
  for (const f of faelle) {
    it(`behält Länge und Zeilenenden: ${JSON.stringify(f).slice(0, 40)}`, () => {
      const aus = textMitGeleertenKommentaren(f);
      expect(aus).toHaveLength(f.length);
      expect(aus.replace(/[^\r\n]/g, '')).toBe(f.replace(/[^\r\n]/g, ''));
      expect(aus).not.toContain('geheim');
      expect(aus).not.toContain('weg');
    });
  }

  it('gibt einen Text ohne Marker unverändert zurück', () => {
    const t = 'kein Kommentar hier';
    expect(textMitGeleertenKommentaren(t)).toBe(t);
  });
});

// Runde 2 der Reviews zu 4T-003046: Wege, deren Fundstellen aus dem rohen Text
// stammen, bleiben ohne Kommentarschutz (Zweitblick, Befund 1), und die
// Kosten-Grenze je Dokument greift (Zweitblick, Hinweis 4).
describe('Ersetzen mit Fundstellen aus dem rohen Text (4T-003046, Runde 2)', () => {
  it('sichert einen Kalender-Wert im Kommentar, ohne die Datei abzuweisen', async () => {
    const root = makeRoot();
    const text = `A @{K: 1} ${P}alt @{K: 2}${P}\n`;
    const ziel = write(root, 'werte.md', text);
    // Der Bezugs-Stand der Datei entsteht mit dem Suchlauf.
    await suche(root, 'A');
    const offsets = [text.indexOf('@{K: 1}'), text.indexOf('@{K: 2}')];
    const historie = createMddHistory({
      getStore: () => ({ get: (s, vorgabe) => (s === 'historyEnabled' ? false : vorgabe) }),
      areaOfWindow: () => ({ rootPath: root }),
      readAreaHistoryDefault: async () => undefined,
    });
    const { ersetzeImBereich } = createAreaReplace({
      resolveHistoryFor: historie.resolveHistoryFor,
      recordMddOnSave: historie.recordMddOnSave,
    });
    const antwort = await ersetzeImBereich(root, {
      muster: '(?<!@)@\\{[^{}\\n]*\\}',
      flags: 'g',
      ersetzung: '',
      regexModus: false,
      dateien: [{ pfad: ziel, offsets, ersetzungen: ['@{K: eins}', '@{K: zwei}'] }],
    });
    expect(antwort.fehlgeschlagen).toEqual([]);
    expect(antwort.geaendert).toEqual([{ pfad: ziel, anzahl: 2 }]);
    expect(fs.readFileSync(ziel, 'utf8')).toBe(`A @{K: eins} ${P}alt @{K: zwei}${P}\n`);
  });
});

describe('Kosten-Grenze je Dokument (4T-003046, Runde 2)', () => {
  it('leert nach Erreichen der Grenze die übrigen Zeilen eines Sonder-Blocks ganz', () => {
    // Jede Zeile kostet rund 2 · 900 · 880 Schritte, zusammen über 2 · 10⁷.
    const zeile = (k) => `| ${'w'.repeat(880)}${k} ${P}geheim${P} | x |`;
    const zeilen = Array.from({ length: 20 }, (_, k) => zeile(k));
    const text = '```perspective-datatable\n| A | B |\n|---|---|\n' + zeilen.join('\n') + '\n```\n';
    const aus = textMitGeleertenKommentaren(text);
    expect(aus).toHaveLength(text.length);
    expect(aus).not.toContain('geheim');
    const ausZeilen = aus.split('\n').slice(3, 23);
    // Die ersten Zeilen sind abgeglichen und tragen ihren sichtbaren Text …
    expect(ausZeilen[0]).toContain('w'.repeat(880));
    // … die letzten sind ganz geleert.
    expect(ausZeilen[19].trim()).toBe('');
  });
});

// Zweitblick zu 4T-003046, Runde 2, Hinweis 4 (zweiter Teil): Die Grenze des
// Kopf-Blocks folgt der Anzeige (extractFrontmatter). Eine Schluss-Zeile mit
// geschütztem Leerzeichen dahinter beendet dort keinen Kopf-Block; der
// Kommentar gehört zum Rumpf und wird geleert.
describe('Grenze des Kopf-Blocks wie in der Anzeige (4T-003046, Runde 2)', () => {
  it('leert einen Kommentar, wenn die Schluss-Zeile für die Anzeige keinen Kopf-Block beendet', () => {
    const text = `---\n${P}geheim${P}\n---\u00A0\n\nText.\n`;
    const aus = textMitGeleertenKommentaren(text);
    expect(aus).toHaveLength(text.length);
    expect(aus).not.toContain('geheim');
  });
});
