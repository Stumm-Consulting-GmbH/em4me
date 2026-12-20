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
  feldTextMitGeleertenKommentaren,
  feldTextOhneKommentare,
  kommentarSperre,
  setzeKommentarRegel,
  textMitGeleertenKommentaren,
} = require('../../src/main/index/index-kommentare.js');
const {
  kommentarSperre: kommentarSperreKern,
  zellTextMitGeleertenKommentaren,
} = require('../../src/shared/markdown/plugins/comments-geleert.js');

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

  // 4T-003138 (Story 4S-000891, AK11): Ein Rückverweis setzt nur sichtbaren
  // Text ein, und jeder Kommentar, über den ein Treffer reicht, steht danach
  // Zeichen für Zeichen im Text, auch mit seinen Zeilenumbrüchen. Lage des
  // Ersatzes (Entscheidung E1): Ein Kommentar am Anfang des Treffers bleibt vor
  // dem Ersatz, alle übrigen folgen ihm in ihrer Reihenfolge.
  async function regexErsatz(text, muster, ersetzung, kommentare) {
    const root = makeRoot();
    const ziel = write(root, 'notiz.md', text);
    const aus = await sucheUndErsetze(root, ziel, { muster, ersetzung, regexModus: true });
    expect(aus).not.toContain('\u0000');
    for (const k of kommentare) expect(aus).toContain(k);
    return aus;
  }
  const geheim = `${P}geheim${P}`;

  it('Fall 1: setzt über den ganzen Treffer keine Füllzeichen ein, Kommentar in der Mitte', async () => {
    const aus = await regexErsatz(`Wort${geheim} Ende\n`, 'Wort.*Ende', '[$&]', [geheim]);
    expect(aus).toBe(`[Wort Ende]${geheim}\n`);
  });

  it('Fall 2: setzt über nummerierte Gruppen keine Füllzeichen ein', async () => {
    const aus = await regexErsatz(`Wort${geheim} Ende\n`, '(Wort)(.*)(Ende)', '$1$2$3', [geheim]);
    expect(aus).toBe(`Wort Ende${geheim}\n`);
  });

  it('Fall 3: setzt über benannte Gruppen keine Füllzeichen ein', async () => {
    const aus = await regexErsatz(
      `Wort${geheim} Ende\n`,
      '(?<a>Wort)(?<b>.*)(?<c>Ende)',
      '$<a>$<b>$<c>',
      [geheim],
    );
    expect(aus).toBe(`Wort Ende${geheim}\n`);
  });

  it('Fall 4: lässt einen Kommentar am Anfang des Treffers vor dem Ersatz', async () => {
    const aus = await regexErsatz(`Zeile\n${geheim}Wort Ende\n`, ' *Wort', '[$&]', [geheim]);
    expect(aus).toBe(`Zeile\n${geheim}[Wort] Ende\n`);
  });

  it('Fall 5: setzt bei einem Kommentar am Ende des Treffers keine Füllzeichen ein', async () => {
    const intern = `${P}intern${P}`;
    const aus = await regexErsatz(`Preis 10 ${intern}\nNächste\n`, 'Preis.*', '[$&]', [intern]);
    expect(aus).toBe(`[Preis 10 ]${intern}\nNächste\n`);
  });

  it('Fall 6: hält zwei Kommentare eines Treffers in ihrer Reihenfolge hinter dem Ersatz', async () => {
    const eins = `${P}eins${P}`;
    const zwei = `${P}zwei${P}`;
    const aus = await regexErsatz(`Wort${eins} und ${zwei} Ende\n`, 'Wort.*Ende', '[$&]', [
      eins,
      zwei,
    ]);
    expect(aus).toBe(`[Wort und  Ende]${eins}${zwei}\n`);
  });

  it('Fall 7: hält den Zeilenumbruch in einem Kommentar, über den der Treffer reicht', async () => {
    const k = `${P}a\nb${P}`;
    const aus = await regexErsatz(`X${k}Y\n`, 'X[^]*?Y', 'Z', [k]);
    expect(aus).toBe(`Z${k}\n`);
  });

  it('Fall 8: schreibt nicht in einen Kommentar, in dem der Treffer über einen Zeilenumbruch reicht', async () => {
    const k = `${P}a \n b${P}`;
    const aus = await regexErsatz(`x${k}y`, '\\s+', '_', [k]);
    expect(aus).toBe(`x${k}y`);
  });

  it('Fall 9: hält jede Zeile eines privaten Rests hinter einem Marker ohne Partner', async () => {
    const rest = `${P}offen\nzweite Zeile\n\ndritte Zeile\n`;
    const aus = await regexErsatz(`Anfang und\n${rest}`, '\\s+', '_', [rest]);
    expect(aus).toBe(`Anfang_und_${rest}`);
  });

  it('Fall 9b: hält den Zeilenumbruch eines Kommentars in einem Abfrage-Block', async () => {
    const k = `${P}a\ngeheim${P}`;
    const text = '```perspective-query\nFROM x ' + k + ' Preis\n```\n';
    const aus = await regexErsatz(text, 'x[^]*?Preis', 'Y', [k]);
    expect(aus).toBe('```perspective-query\nFROM Y' + k + '\n```\n');
  });

  // 4T-003138 (Epic 3E-000488), Sicherheits-Review: Sonder-Block unterhalb der
  // obersten Ebene. Die Folgezeile eines mehrzeiligen Kommentars beginnt dort
  // mit dem Vorspann des Zitats oder der Einrückung des Listen-Eintrags; eine
  // leere Zeile des Kommentars besteht dort nur aus diesem Vorspann.
  const abfrage = (vorspann, k) =>
    [
      `${vorspann}\`\`\`perspective-query`,
      `${vorspann}FROM x ${k} Preis`,
      `${vorspann}\`\`\``,
      '',
    ].join('\n');

  it('Fall 9c: hält den Zeilenumbruch eines Kommentars in einem Abfrage-Block in einem Zitat', async () => {
    for (const k of [
      `${P}a\n> geheim${P}`,
      `${P}a \n>  geheim${P}`,
      `${P}a\n>\n> geheim${P}`,
      `${P}a\n> \n> geheim${P}`,
    ]) {
      await regexErsatz(abfrage('> ', k), '\\s+', '_', [k]);
    }
  });

  it('Fall 9d: hält den Zeilenumbruch eines Kommentars in einem Abfrage-Block in einem Listen-Eintrag', async () => {
    for (const k of [
      `${P}a\n  geheim${P}`,
      `${P}a \n   geheim${P}`,
      `${P}a\n\n  geheim${P}`,
      `${P}a\n  \n  geheim${P}`,
    ]) {
      await regexErsatz('- Punkt\n\n' + abfrage('  ', k), '\\s+', '_', [k]);
    }
  });

  it('Fall 9e: hält eine Zeile nur aus Leerraum in einem Kommentar eines Abfrage-Blocks', async () => {
    for (const k of [`${P}a\n   \ngeheim${P}`, `${P}a\n\t\n \ngeheim${P}`]) {
      await regexErsatz(abfrage('', k), '\\s+', '_', [k]);
    }
  });

  // 4T-003138 (Epic 3E-000488), Sicherheits-Review der Folge-Runde: Kommentar
  // über drei Zeilen, die mittlere ohne Marker hinter dem Vorspann.
  it('Fall 9f: schreibt in einem Abfrage-Block unterhalb der obersten Ebene nicht in einen Kommentar über drei Zeilen', async () => {
    for (const [kopf, vorspann] of [
      ['', '> '],
      ['- Punkt\n\n', '  '],
      ['- Punkt\n\n', '\t'],
    ]) {
      const k = `${P}a\n${vorspann}mitte\n${vorspann}geheim${P}`;
      await regexErsatz(kopf + abfrage(vorspann, k), '\\s+', '_', [k]);
    }
  });

  // 4T-003138 (Epic 3E-000488), Zweitblick Runde 4, Befund 1: Auf der
  // Schlusszeile des Kommentars trägt die bereinigte Fassung den Vorspann.
  // Sperrte Lesart 1 ihn mit, trug die falsche Lesart 0 mehr: Das Wort im
  // Kommentar blieb ersetzbar, und ein Leerraum-Muster schrieb in den Kommentar.
  const rahmen = [
    ['', '> '],
    ['- Punkt\n\n', '  '],
  ];
  it('Fall 9g: ersetzt auf der Schlusszeile eines Kommentars unterhalb der obersten Ebene das sichtbare Wort, nicht das im Kommentar', async () => {
    for (const [kopf, vorspann] of rahmen) {
      const k = `${P}a\n${vorspann}Preis alt${P}`;
      const root = makeRoot();
      const ziel = write(root, 'abfrage.md', kopf + abfrage(vorspann, k));
      expect(await sucheUndErsetze(root, ziel, { muster: 'Preis', ersetzung: 'Wert' })).toBe(
        (kopf + abfrage(vorspann, k)).replace(/ Preis\n/, ' Wert\n'),
      );
    }
  });

  it('Fall 9h: schreibt auf der Schlusszeile eines Kommentars unterhalb der obersten Ebene keinen Leerraum in den Kommentar', async () => {
    for (const [kopf, vorspann] of rahmen) {
      const k = `${P}a\n${vorspann}ge heim${P}`;
      await regexErsatz(kopf + abfrage(vorspann, k), '\\s+', '_', [k]);
    }
  });

  // 4T-003209, Nr. 14: Hinter einem Marker ohne Partner sind die Folgezeilen
  // eines Sonder-Blocks bis zum Block-Ende geleert, der Schluss-Zaun nicht.
  // Der Umbruch vor dem Zaun gehört zum privaten Rest; ohne Sperre rückte der
  // Zaun an die Zeile davor, der Block schlösse nicht mehr, und der Text
  // dahinter würde Rumpf des Blocks.
  it('Fall 9i: hält den Schluss-Zaun eines Abfrage-Blocks hinter einem Marker ohne Partner auf eigener Zeile', async () => {
    const k = `${P}offen\nweiter`;
    const text = '```perspective-query\nFROM x ' + k + '\n```\nRest\n';
    const aus = await regexErsatz(text, '\\s+(?=```\\n)', '_', [k]);
    expect(aus).toBe('```perspective-query\nFROM x_' + k + '\n```\nRest\n');
  });

  // 4T-003209, Nr. 14: Dieselbe Form am Ende einer Zelle eines Zell-Blocks.
  // Der Anfang der nächsten Zelle bleibt auf eigener Zeile.
  it('Fall 9j: hält den Anfang der nächsten Zelle eines Datensatz-Blocks hinter einem Marker ohne Partner auf eigener Zeile', async () => {
    const k = `${P}offen\nweiter`;
    const text = '```perspective-records\n| a\nx ' + k + '\n| b\n```\n';
    const aus = await regexErsatz(text, '\\s+(?=\\| b)', '_', [k]);
    expect(aus).toBe('```perspective-records\n| a\nx_' + k + '\n| b\n```\n');
  });

  // 4T-003209, Nr. 13: In einer Zell-Zeile steht ein Marker in einem
  // Code-Stück vor einem privaten Kommentar. Die Zell-Regel lässt das
  // Code-Stück wörtlich stehen, die Marker-Stellen des Abgleichs kennen es
  // nicht; eine Lesart hielt dann das Wort im Kommentar und leerte das gleiche
  // sichtbare. Die Zeile wird auf der sicheren Seite ganz geleert, ihre
  // Umbrüche zu den Nachbarzeilen sind gesperrt.
  it('Fall 9k: findet und ersetzt in einer Zell-Zeile mit Marker im Code-Stück kein Wort des Kommentars', async () => {
    const zeile = `| \`abc ${P}\` ${P}Preis${P} Preis`;
    const text = '```perspective-records\n' + zeile + '\n```\nPreis draußen\n';
    const root = makeRoot();
    const ziel = write(root, 'datensaetze.md', text);
    const res = await suche(root, 'Preis');
    expect(res.treffer.map((t) => t.sprung.offset)).toEqual([text.lastIndexOf('Preis')]);
    expect(await sucheUndErsetze(root, ziel, { muster: 'Preis', ersetzung: 'Wert' })).toBe(
      text.replace('Preis draußen', 'Wert draußen'),
    );
    const aus = kommentarSperre(text);
    expect(aus.leer.split('\n')[1]).toBe('\u0000'.repeat(zeile.length));
    const erster = text.indexOf('\n');
    expect(aus.umbrueche).toEqual([erster, text.indexOf('\n', erster + 1)]);
  });

  it('Fall 10:ersetzt mit Blick nach vorn auch ohne Kommentar, statt nur zu zählen', async () => {
    const aus = await regexErsatz('Wort Ende, Wort Mitte\n', 'Wort(?= Ende)', 'X', []);
    expect(aus).toBe('X Ende, Wort Mitte\n');
  });
});

// 4T-003139: Mermaid kennt `%%{ … }%%` als Steuer-Anweisung (Konfigurations-
// Angabe). Steht dahinter in derselben Zeile ein privater Kommentar, entfällt in
// der Anzeige allein der Kommentar; die Suche folgt dem: Der Kommentar-Text ist
// nicht auffindbar, die Konfigurations-Angabe bleibt samt ihren Markern stehen.
describe('Mermaid-Zeile mit Konfigurations-Angabe und Kommentar (4T-003139)', () => {
  const konfig = `${P}{init: {'theme': 'dark'}}${P}`;
  const kommentar = ` ${P}Geheimwort${P}`;
  const diagramm = '```mermaid\n' + konfig + kommentar + '\ngraph TD\nA-->B\n```\n';

  it('findet den Kommentar-Text nicht und die Konfigurations-Angabe an ihrer Stelle', async () => {
    const root = makeRoot();
    write(root, 'diagramm.md', diagramm);
    expect((await suche(root, 'Geheimwort')).treffer).toHaveLength(0);
    const res = await suche(root, `${P}\\{init`);
    expect(res.treffer).toHaveLength(1);
    expect(res.treffer[0].sprung.offset).toBe(diagramm.indexOf(konfig));
    expect((await suche(root, 'graph TD')).treffer).toHaveLength(1);
  });

  it('leert in der Zeile genau den Kommentar', () => {
    expect(textMitGeleertenKommentaren(diagramm)).toBe(
      '```mermaid\n' + konfig + ' '.repeat(kommentar.length) + '\ngraph TD\nA-->B\n```\n',
    );
  });

  // Sicherheits-Review Runde 1, Befund 1: Eine Steuer-Anweisung innerhalb eines
  // privaten Kommentars entfällt mit ihm. Ihre Marker dürfen in keiner Lesart
  // frei werden, sonst hält der Abgleich ihren Text im Kommentar. Geprüft mit
  // der Beispielzeile des Befunds und ohne die Anweisung davor.
  for (const vorn of [`${P}{x}${P} `, '']) {
    it(`hält keine Steuer-Anweisung innerhalb eines Kommentars: ${JSON.stringify(vorn)}`, async () => {
      const innen = `${P} a ${P}{ si}${P} b ${P}`;
      const text = '```mermaid\n' + vorn + innen + ' sicht\ngraph TD\n```\n';
      expect(textMitGeleertenKommentaren(text)).toBe(
        '```mermaid\n' + vorn + ' '.repeat(innen.length) + ' sicht\ngraph TD\n```\n',
      );
      const root = makeRoot();
      write(root, 'diagramm.md', text);
      const res = await suche(root, 'si');
      expect(res.treffer.map((t) => t.sprung.offset)).toEqual([text.indexOf('sicht')]);
    });
  }

  // Gegenprobe: Außerhalb von Mermaid ist dieselbe Form ein privater Kommentar.
  it('leert in einer Datentabelle einen Kommentar in Klammer-Form weiter', () => {
    const zeile = `| ${P}{geheim}${P} eins | zwei |`;
    const text = '```perspective-datatable\n| A | B |\n|---|---|\n' + zeile + '\n```\n';
    const aus = textMitGeleertenKommentaren(text);
    expect(aus).not.toContain('geheim');
    expect(aus).toContain('eins | zwei |');
  });

  // 4T-003138, Hinweis des Sicherheits-Reviews aus Runde 2 zu 4T-003139: Eine
  // Steuer-Anweisung über zwei Zeilen. Auf ihrer Schlusszeile ist der erste
  // Marker der Schluss der Anweisung und kein Kommentar-Marker; vorher hielt der
  // Abgleich dort das Wort im Kommentar und leerte das gleiche sichtbare Wort.
  it('hält auf der Schlusszeile einer mehrzeiligen Steuer-Anweisung das sichtbare Wort, nicht das im Kommentar', async () => {
    const schluss = `"theme":"dark" }${P} `;
    const privat = `${P} sicht ${P}`;
    const text = '```mermaid\n' + `${P}{init: {\n` + schluss + privat + ' sicht\ngraph TD\n```\n';
    expect(textMitGeleertenKommentaren(text)).toBe(
      '```mermaid\n' +
        `${P}{init: {\n` +
        schluss +
        ' '.repeat(privat.length) +
        ' sicht\ngraph TD\n```\n',
    );
    const root = makeRoot();
    write(root, 'diagramm.md', text);
    const res = await suche(root, 'sicht');
    expect(res.treffer.map((t) => t.sprung.offset)).toEqual([text.lastIndexOf('sicht')]);
  });

  // 4T-003138, Hinweis des Zweitblicks aus Runde 2 zu 4T-003139: In einem
  // Sonder-Block ohne Mermaid-Regel ist die Klammer-Form ein gewöhnliches
  // Marker-Paar. Schließt ihr erster Marker einen Kommentar aus der Vorzeile,
  // steht der Text zwischen den Markern sichtbar da. Die Sperre der
  // Steuer-Anweisung leerte ihn, und weil dann keine Lesart die Zeile trug,
  // hielt der Abgleich einzelne Zeichen des Kommentars dahinter.
  it('hält in einem Abfrage-Block den sichtbaren Text in Klammer-Form hinter einem Kommentar aus der Vorzeile', async () => {
    const zeile = `ende ${P}{sichtbar}${P} wieder geheim`;
    const text = '```perspective-query\nFROM x ' + `${P}anfang\n` + zeile + '\n```\n';
    expect(textMitGeleertenKommentaren(text)).toBe(
      '```perspective-query\nFROM x ' +
        ' '.repeat(8) +
        '\n' +
        ' '.repeat(7) +
        '{sichtbar}' +
        ' '.repeat(16) +
        '\n```\n',
    );
    const root = makeRoot();
    write(root, 'abfrage.md', text);
    for (const wort of ['anfang', 'ende', 'geheim', 'wieder']) {
      expect((await suche(root, wort)).treffer).toHaveLength(0);
    }
    const res = await suche(root, 'sichtbar');
    expect(res.treffer.map((t) => t.sprung.offset)).toEqual([text.indexOf('sichtbar')]);
  });

  // Gegenprobe zur Sperre: Im Mermaid-Diagramm steht dieselbe Form hinter
  // einem Kommentar aus der Vorzeile in diesem Kommentar. Die Lesart ohne
  // Sperre trägt dort nicht mehr als die mit Sperre und gilt deshalb nicht.
  it('hält im Mermaid-Diagramm keine Steuer-Anweisung in einem Kommentar aus der Vorzeile', async () => {
    const innen = `${P}{ si}${P} b ${P}`;
    const text = '```mermaid\ngraph TD\n' + `A ${P} offen\n` + innen + ' sicht\n```\n';
    expect(textMitGeleertenKommentaren(text)).toBe(
      '```mermaid\ngraph TD\nA ' +
        ' '.repeat(8) +
        '\n' +
        ' '.repeat(innen.length) +
        ' sicht\n```\n',
    );
    const root = makeRoot();
    write(root, 'diagramm.md', text);
    const res = await suche(root, 'si');
    expect(res.treffer.map((t) => t.sprung.offset)).toEqual([text.indexOf('sicht')]);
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

  // 4T-003136: Die Regel der Zelle für den Feld-Wert eines Datensatzes. Sie
  // kennt keinen Kopf-Block und keinen Sonder-Block.
  describe('Zell-Text (4T-003136)', () => {
    it('leert zwei Kommentare einer Zelle zeichengenau', () => {
      const t = `a ${P}x${P} b ${P}yy${P} c`;
      expect(zellTextMitGeleertenKommentaren(t, ' ')).toBe(
        `a ${' '.repeat(5)} b ${' '.repeat(6)} c`,
      );
    });

    it('leert hinter einem Marker ohne Partner den Rest und hält den Zeilenumbruch', () => {
      const t = `vorn ${P}offen\nweiter`;
      const aus = zellTextMitGeleertenKommentaren(t, ' ');
      expect(aus).toBe(`vorn ${' '.repeat(7)}\n${' '.repeat(6)}`);
    });

    it('leert einen Wert in der Form eines Kopf-Blocks, anders als die Regel des Dokuments', () => {
      const t = `---\n${P}geheim${P}\n---\nText`;
      expect(zellTextMitGeleertenKommentaren(t, ' ')).toBe(`---\n${' '.repeat(10)}\n---\nText`);
      expect(textMitGeleertenKommentaren(t)).toBe(t);
    });

    it('lässt ein Code-Stück mit Markern stehen, sobald die Code-Frage angemeldet ist', () => {
      const t = `Code \`${P}bleibt${P}\` und ${P}weg${P}`;
      expect(feldTextMitGeleertenKommentaren(t)).toBe(
        `Code \`${P}bleibt${P}\` und ${' '.repeat(7)}`,
      );
      expect(feldTextOhneKommentare(t)).toBe(`Code \`${P}bleibt${P}\` und `);
    });

    it('gibt einen Wert ohne Marker und einen Nicht-Text unverändert zurück', () => {
      expect(feldTextMitGeleertenKommentaren('ohne')).toBe('ohne');
      expect(feldTextOhneKommentare('ohne')).toBe('ohne');
      expect(feldTextMitGeleertenKommentaren(7)).toBe(7);
    });
  });

  // 4T-003138: Die Stellen der Zeilenumbrüche, die in einem privaten Kommentar
  // liegen. Im geleerten Text sind sie von einem Umbruch zwischen zwei
  // Kommentaren nicht zu unterscheiden; das Ersetzen sperrt sie zusätzlich.
  describe('Zeilenumbrüche in Kommentaren (4T-003138)', () => {
    const stellen = (text, teil) => {
      const von = text.indexOf(teil);
      return Array.from({ length: teil.length }, (_, k) => von + k);
    };

    it('lässt den Umbruch zwischen zwei Kommentaren frei', () => {
      const t = `${P}a${P}\n${P}b${P}\n`;
      const aus = kommentarSperre(t);
      expect(aus.umbrueche).toEqual([]);
      expect(aus.leer).toBe(textMitGeleertenKommentaren(t, '\u0000'));
    });

    it('sperrt jeden Umbruch in einem Kommentar des Fließtexts, auch mit Wagenrücklauf', () => {
      const t = `mehr\n${P}zeile1\r\n\nzeile2${P} rest\n`;
      const aus = kommentarSperre(t);
      expect(aus.umbrueche).toEqual(stellen(t, '\r\n\n'));
      expect(aus.leer).toBe(textMitGeleertenKommentaren(t, '\u0000'));
    });

    it('sperrt in einem Abfrage-Block den Umbruch eines Kommentars über zwei Zeilen', () => {
      const t = '```perspective-query\nFROM x ' + `${P}a\n\ngeheim${P} Preis` + '\n```\n';
      expect(kommentarSperre(t).umbrueche).toEqual(stellen(t, '\n\n'));
    });

    // 4T-003138 (Epic 3E-000488), Sicherheits-Review: Eine leere Zeile des
    // Kommentars trägt im Zitat und im Listen-Eintrag nur den Vorspann.
    it('sperrt in einem Abfrage-Block im Zitat und im Listen-Eintrag die Umbrüche um eine Zeile nur aus Vorspann und leert sie', () => {
      for (const [vorspann, mitte] of [
        ['> ', '>'],
        ['> ', '> '],
        ['  ', '  '],
      ]) {
        const k = `${P}a\n${mitte}\n${vorspann}geheim${P}`;
        const kopf = vorspann === '  ' ? '- Punkt\n\n' : '';
        const t = `${kopf}${vorspann}\`\`\`perspective-query\n${vorspann}FROM x ${k} Preis\n${vorspann}\`\`\`\n`;
        const aus = kommentarSperre(t);
        const ab = t.indexOf(k);
        const erster = t.indexOf('\n', ab);
        expect(aus.umbrueche, JSON.stringify(k)).toEqual([erster, erster + mitte.length + 1]);
        expect(aus.leer.slice(ab, ab + k.length), JSON.stringify(k)).toBe(
          k.replace(/[^\n]/g, '\u0000'),
        );
        expect(aus.leer.length).toBe(t.length);
      }
    });

    // 4T-003138 (Epic 3E-000488), Sicherheits-Review der Folge-Runde: Die
    // mittlere Zeile eines Kommentars über drei Zeilen trägt keinen Marker; der
    // Zeilen-Abgleich hält ihren Vorspann und leert nur den Rest.
    for (const [name, kopf, vorspann] of [
      ['im Zitat', '', '> '],
      ['im Listen-Eintrag', '- Punkt\n\n', '  '],
      ['mit Tabulator-Einzug', '- Punkt\n\n', '\t'],
    ]) {
      it(`sperrt in einem Abfrage-Block ${name} beide Umbrüche eines Kommentars über drei Zeilen`, () => {
        const k = `${P}a\n${vorspann}mitte\n${vorspann}geheim${P}`;
        const t = `${kopf}${vorspann}\`\`\`perspective-query\n${vorspann}FROM x ${k} Preis\n${vorspann}\`\`\`\n`;
        const aus = kommentarSperre(t);
        const ab = t.indexOf(k);
        const erster = t.indexOf('\n', ab);
        expect(aus.umbrueche).toEqual([erster, t.indexOf('\n', erster + 1)]);
        expect(aus.leer.slice(ab, ab + k.length)).toBe(k.replace(/[^\n]/g, '\u0000'));
        expect(aus.leer.length).toBe(t.length);
        expect(aus.leer.slice(ab + k.length)).toBe(t.slice(ab + k.length));
      });
    }

    // Sichere Seite der Regel: Ein eigener Kommentar, der seine Zeile ganz
    // füllt, gilt hinter einer Zeile, die mit einem Kommentar endet, als
    // zusammenhängend.
    it('sperrt im Zitat den Umbruch vor einem Kommentar, der seine Zeile ganz füllt', () => {
      const t = `> \`\`\`perspective-query\n> FROM x ${P}a${P}\n> ${P}b${P}\n> \`\`\`\n`;
      const aus = kommentarSperre(t);
      expect(aus.umbrueche).toEqual([t.indexOf('\n', t.indexOf('FROM'))]);
      expect(aus.leer.split('\n')[2]).toBe('\u0000'.repeat(7));
    });

    it('lässt im Zitat eine Zeile nur aus Vorspann hinter sichtbarem Text stehen', () => {
      const t = `> \`\`\`perspective-query\n> FROM x ${P}a${P} sichtbar\n>\n> ${P}b${P} Preis\n> \`\`\`\n`;
      const aus = kommentarSperre(t);
      expect(aus.umbrueche).toEqual([]);
      expect(aus.leer.split('\n')[2]).toBe('>');
    });

    // Zweitblick der Folge-Runde, Hinweis 4: Zwei getrennte Kommentare, die an
    // Zeilenende und Zeilenanfang stoßen. Der Vorspann der dritten Zeile gehört
    // zu keinem Kommentar, die Folge gilt deshalb nicht als zusammenhängend.
    it('lässt im Zitat eine Zeile nur aus Vorspann zwischen zwei getrennten Kommentaren stehen', () => {
      // Zweitblick Runde 4 (Epic 3E-000488): Beginnt die Zeile hinter dem Vorspann
      // mit einem eigenen Kommentar, gilt der Umbruch auf der sicheren Seite als
      // gesperrt; die Gegenprobe beginnt deshalb mit sichtbarem Text.
      const t = `> \`\`\`perspective-query\n> FROM x ${P}a${P}\n>\n> Preis ${P}b${P}\n> \`\`\`\n`;
      const aus = kommentarSperre(t);
      expect(aus.umbrueche).toEqual([]);
      expect(aus.leer.split('\n')[2]).toBe('>');
    });

    // 4T-003138 (Epic 3E-000488), Zweitblick Runde 4, Befund 1.
    it('leert im Zitat und im Listen-Eintrag die Schlusszeile eines Kommentars ganz und sperrt den Umbruch davor', () => {
      for (const [kopf, vorspann] of [
        ['', '> '],
        ['- Punkt\n\n', '  '],
      ]) {
        const k = `${P}a\n${vorspann}ge heim${P}`;
        const t = `${kopf}${vorspann}\`\`\`perspective-query\n${vorspann}FROM x ${k} .\n${vorspann}\`\`\`\n`;
        const aus = kommentarSperre(t);
        const ab = t.indexOf(k);
        expect(aus.umbrueche).toEqual([t.indexOf('\n', ab)]);
        expect(aus.leer.slice(ab, ab + k.length)).toBe(k.replace(/[^\n]/g, '\u0000'));
      }
    });

    // 4T-003209, Nr. 12: Sichere Seite auf oberster Ebene eines Sonder-Blocks.
    // Beginnt eine eingerückte Zeile hinter ihrer Einrückung mit einem eigenen
    // Kommentar und endet die Zeile davor mit einem, ist der Umbruch dazwischen
    // gesperrt, und die Einrückung wird mit geleert.
    it('Fall 9l: sperrt im Diagramm-Block den Umbruch vor einer eingerückten Zeile, die mit einem Kommentar beginnt', () => {
      const t = '```mermaid\ngraph TD ' + `${P}a${P}\n    ${P}b${P}` + '\n```\n';
      const aus = kommentarSperre(t);
      expect(aus.umbrueche).toEqual(stellen(t, '\n    ').slice(0, 1));
      expect(aus.leer.split('\n')[1].startsWith('graph TD ')).toBe(true);
      expect(aus.leer.split('\n')[2]).toBe('\u0000'.repeat(9));
    });

    it('lässt in einem Abfrage-Block den Umbruch hinter sichtbarem Text frei', () => {
      const t = '```perspective-query\nFROM x ' + `${P}a${P} y\n${P}b${P} Preis` + '\n```\n';
      expect(kommentarSperre(t).umbrueche).toEqual([]);
    });

    it('sperrt auf der sicheren Seite jeden Umbruch des Rumpfs, nicht den des Kopf-Blocks', () => {
      const t = `---\na: 1\n---\nx ${P}a${P}\ny\n`;
      const aus = kommentarSperreKern(t, () => null);
      const rumpfAb = t.indexOf('x ');
      expect(aus.umbrueche).toEqual([t.indexOf('\n', rumpfAb), t.length - 1]);
      expect(aus.leer.slice(0, rumpfAb)).toBe(t.slice(0, rumpfAb));
    });

    it('meldet ohne Kommentar nichts', () => {
      expect(kommentarSperre('kein Kommentar\nhier')).toEqual({
        leer: 'kein Kommentar\nhier',
        umbrueche: [],
      });
    });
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
