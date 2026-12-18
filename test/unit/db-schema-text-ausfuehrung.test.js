// 4T-002539 Teil B (Epic 3E-000267, F2 A, F3 B, F5 A, O9, O16, O17; E-D, E-E):
// «Als Schema-Änderung ausführen» in der Rückfrage beim Speichern und der
// Schema-Schritt ohne Rückfrage, am Speicher-Kanal (`file:save`, `file:saveAs`).
//
// Geprüft wird an der realen Konstellation: echter Datei-Ordner, echter
// Schema-Auftrag mit Sperr-Verwaltung, Klammer und Wiederanlauf, echter Eintrag
// der Schritte, echte Erkennung und echter Beleg. Ersetzt sind allein das
// Meldungs-Fenster (es antwortet der Reihe nach mit den Knöpfen des Falls), die
// Sicht des Index und die Auskunft über ungespeicherte Stände.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const { speicherFehlerInhalt } = require('../../src/main/ipc/speicher-fehler-inhalt.js');
const {
  erzeugeDefinitionsRueckfrage,
} = require('../../src/main/database/definitions-rueckfrage.js');
const {
  erzeugeDefinitionsBelegBeimSpeichern,
  deuteDefinitionsBeleg,
} = require('../../src/main/database/definitions-beleg.js');
const { erzeugeSchemaAuftrag } = require('../../src/main/database/schema-auftrag.js');
const { trageSchemaSchrittEin } = require('../../src/main/database/schema-schritt-eintrag.js');
const { vorpruefung } = require('../../src/main/database/schema-text-ausfuehrung.js');
const { erkenneTextAenderungen } = require('../../src/main/database/schema-text-erkennung.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = require('../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require('../../src/main/database/intent-recovery.js');
const { belegPfadFuer } = require('../../src/main/database/change-log.js');
const { leseBelege } = require('../../src/shared/database/change-record.js');
const DE = require('../../src/i18n/fragments/de/database.json');

const KONFIG = { leseKonfig: async () => undefined };
const KOPF = ['---', 'db-table:', '  lastId: 2', '  fields:'];
const FELDER = [
  '    - name: title',
  '    - name: author',
  '    - name: pages',
  '      type: number',
];
const RUMPF = [
  '---',
  '',
  '# Library',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| Lem',
  '| 224',
  '|- id="r-00002"',
  '| Erdsee',
  '| Le Guin',
  '| 320',
  '```',
  '',
];
const TABELLE = [...KOPF, ...FELDER, ...RUMPF].join('\n');
const tabelleMit = (felder, rumpf = RUMPF) => [...KOPF, ...felder, ...rumpf].join('\n');
// pages vor author
const UMSORTIERT = tabelleMit([...FELDER.slice(0, 1), ...FELDER.slice(2), FELDER[1]]);

let tmpDirs = [];
afterEach(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
  tmpDirs = [];
});

function bereich(text = TABELLE) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-textausf-'));
  tmpDirs.push(wurzel);
  const datei = path.join(wurzel, 'Library.md');
  fs.writeFileSync(datei, text, 'utf8');
  return { wurzel, datei };
}

const lies = (p) => fs.readFileSync(p, 'utf8');

// Ein Bereich mit der Kartei-Tabelle «Authors» und einer Karteikarte.
function kartei() {
  const { wurzel } = bereich();
  fs.mkdirSync(path.join(wurzel, 'Authors'));
  const kopf = path.join(wurzel, 'Authors', 'Authors.md');
  const text = [
    '---',
    'db-table:',
    '  storage: cards',
    '  fields:',
    '    - name: name',
    '    - name: born',
    '      type: number',
    '---',
    '',
  ].join('\n');
  fs.writeFileSync(kopf, text, 'utf8');
  const karte = path.join(wurzel, 'Authors', 'Lem.md');
  fs.writeFileSync(karte, '---\ndb-record: r-00001\nname: Lem\nborn: 1921\n---\n', 'utf8');
  return { wurzel, kopf, karte, text };
}

function belegeIn(datei) {
  const p = belegPfadFuer(datei);
  return fs.existsSync(p) ? leseBelege(lies(p)).belege.map(deuteDefinitionsBeleg) : [];
}

// Der ganze Weg: Schema-Auftrag, Rückfrage, Beleg und Kanal. `knoepfe` ist die
// Folge der Antworten des Meldungs-Fensters.
function strecke(wurzel, { knoepfe = [], ungespeichert = () => false, rechte } = {}) {
  const fragen = [];
  const frage = async (_f, optionen) => {
    fragen.push(optionen);
    // Ein Knopf als Text wählt den Knopf mit dieser Beschriftung.
    const k = knoepfe.length > 0 ? knoepfe.shift() : -1;
    return { response: typeof k === 'string' ? optionen.buttons.indexOf(k) : k };
  };
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  const klammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => klammer.laeuft(v),
  });
  const sicht = () => {
    const pfade = fs
      .readdirSync(wurzel, { recursive: true })
      .filter((n) => n.endsWith('.md'))
      .map((n) => path.join(wurzel, n));
    const marke = (p) => (lies(p).includes('db-table:') ? ['table'] : []);
    return {
      files: new Map(pfade.map((p) => [p, {}])),
      dbKindsPerFile: new Map(pfade.map((p) => [p, marke(p)])),
    };
  };
  const schemaAuftrag = erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer,
    wiederanlauf,
    erweiterungAktiv: () => true,
    rechteFuer: rechte || (async () => ({ status: 'ready', rolle: null, rechte: {} })),
    ungespeichert,
    tabellenSicht: () => ({ status: 'ready', sicht: sicht() }),
    trageSchrittEin: trageSchemaSchrittEin,
    jetzt: () => '2026-11-06T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
    warteAbstaende: [],
  });
  const rueckfrage = erzeugeDefinitionsRueckfrage({
    tabellenSicht: () => ({ status: 'ready', sicht: null, meta: { wurzel } }),
    erweiterungAktiv: () => true,
    frage,
    t: (_f, key) => DE[key] || key,
    schemaAuftrag,
  });
  const beleg = erzeugeDefinitionsBelegBeimSpeichern({
    tabellenSicht: () => ({ status: 'ready', meta: { wurzel } }),
    sperrVerwaltung: verwaltung,
    erweiterungAktiv: () => true,
    jetzt: () => '2026-11-06T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
  });
  const handlers = new Map();
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: {
      showSaveDialog: async () => ({ canceled: false, filePath: path.join(wurzel, 'Library.md') }),
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_w, k) => DE[k] || k,
    isMddPath: () => false,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    saveGuard: { istKonflikt: () => false },
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
    definitionsBeleg: beleg,
    definitionsRueckfrage: rueckfrage,
  });
  return {
    fragen,
    speichere: (pfad, text, opts = {}) =>
      handlers.get('file:save')({ sender: { id: 1 } }, pfad, text, opts),
    speichereUnter: (text) => handlers.get('file:saveAs')({ sender: { id: 1 } }, null, text),
  };
}

const W = (k) => DE[`database.textChange.weg.${k}`];

describe('Ausführbarkeit einer verschiebenden Text-Änderung (4T-002539, E-D, O16)', () => {
  const pruefe = (alt, neu) => vorpruefung(alt, neu, erkenneTextAenderungen(alt, neu));

  it('ist ausführbar bei genau einer Änderung der vier Arten', () => {
    expect(pruefe(TABELLE, UMSORTIERT)).toMatchObject({
      ok: true,
      schritt: { art: 'moveField', reihenfolge: ['title', 'pages', 'author'] },
    });
    expect(pruefe(TABELLE, TABELLE.replace('name: title', 'name: titel'))).toMatchObject({
      ok: true,
      schritt: { art: 'renameField', name: 'title', neuerName: 'titel' },
    });
    expect(pruefe(TABELLE, tabelleMit([FELDER[1], ...FELDER.slice(2)]))).toMatchObject({
      ok: true,
      schritt: { art: 'deleteField', name: 'title' },
    });
    const hinzu = tabelleMit(['    - name: isbn', '      values:', '        - a', ...FELDER]);
    expect(pruefe(TABELLE, hinzu)).toMatchObject({
      ok: true,
      schritt: { art: 'addField', stelle: 0, eintrag: { name: 'isbn', values: ['a'] } },
    });
  });

  it('nennt den Grund: mehrere Änderungen, weitere Änderungen daneben, keine ausführbare Art', () => {
    const zwei = UMSORTIERT.replace('name: title', 'name: titel');
    expect(pruefe(TABELLE, zwei)).toEqual({ ok: false, grund: 'mehrere' });
    expect(pruefe(TABELLE, UMSORTIERT.replace('# Library', '# Bibliothek'))).toEqual({
      ok: false,
      grund: 'daneben',
    });
    expect(pruefe(TABELLE, UMSORTIERT.replace('---\n', '---\ntags: x\n'))).toEqual({
      ok: false,
      grund: 'daneben',
    });
    // N1: `sonstige` sperrt die Vorprüfung nicht mehr; die Planung muss es erklären.
    expect(
      pruefe(TABELLE, UMSORTIERT.replace('  lastId: 2', '  lastId: 2\n  key: title')),
    ).toMatchObject({ ok: true, sonstige: true });
    expect(pruefe(TABELLE, TABELLE.replace('      type: number', '      type: string'))).toEqual({
      ok: false,
      grund: 'nichtGenau',
    });
  });
});

describe('«Als Schema-Änderung ausführen» am Speicher-Kanal (4T-002539, AK3)', () => {
  it('Tabellen-Form, umsortiert: Vorschau, Ausführung, Werte bei ihrem Feld, Schritt und Beleg', async () => {
    const { wurzel, datei } = bereich();
    // Der Editor trägt den ungespeicherten Stand genau dieser Datei.
    const s = strecke(wurzel, { knoepfe: [0, 0], ungespeichert: (p) => p === datei });
    const antwort = await s.speichere(datei, UMSORTIERT);
    expect(s.fragen).toHaveLength(2);
    expect(s.fragen[0].buttons).toEqual([W('ausfuehren'), W('nurText'), W('abbrechen')]);
    expect(s.fragen[0]).toMatchObject({ defaultId: 2, cancelId: 2 });
    expect(s.fragen[0].detail).toContain(DE['database.textChange.executeNote']);
    expect(s.fragen[1].title).toBe(DE['database.textChange.preview.title']);
    expect(s.fragen[1].buttons).toEqual([
      DE['database.fields.confirm'],
      DE['database.fields.cancel'],
    ]);
    expect(s.fragen[1].detail).toContain('Betroffen sind 2 Datensätze.');
    const neu = lies(datei);
    expect(antwort).toEqual({ ok: true, path: datei, content: neu, definitionAusgefuehrt: true });
    expect(neu).toContain('|- id="r-00001"\n| Solaris\n| 224\n| Lem\n');
    expect(neu).toContain('  schemaSteps:\n    - n: 1\n      op: moveField\n');
    const belege = belegeIn(datei);
    expect(belege).toHaveLength(1);
    expect(belege[0]).toMatchObject({ schritt: 1, schrittBis: null, datensaetze: 2 });
    // N4: Art des Verschiebens ohne einzelnes Feld; die Felder mit geänderter Stelle.
    expect(belege[0].aenderung).toEqual({ art: 'moveField', feld: null, neuerName: null });
    expect(belege[0].eintraege.map((e) => e.name).sort()).toEqual(['author', 'pages']);
  });

  it('Hinzufügen mit Vorgabewert bietet beide Wege von F3 B; «Feld leer lassen» schreibt leer', async () => {
    const { wurzel, datei } = bereich();
    const hinzu = tabelleMit([
      ...FELDER.slice(0, 1),
      '    - name: isbn',
      '      default: x',
      ...FELDER.slice(1),
    ]);
    const s = strecke(wurzel, { knoepfe: [0, 1] });
    const antwort = await s.speichere(datei, hinzu);
    expect(s.fragen[1].buttons).toEqual([
      DE['database.textChange.preview.withDefault'],
      DE['database.textChange.preview.withoutDefault'],
      DE['database.fields.cancel'],
    ]);
    expect(antwort.definitionAusgefuehrt, JSON.stringify(antwort)).toBe(true);
    expect(lies(datei)).toContain('| Solaris\n|\n| Lem\n');
    // 4T-002541 (M5): ohne Übernahme keine Angabe im Schritt.
    expect(lies(datei)).toContain('      op: addField\n');
    expect(lies(datei)).not.toContain('fillDefault');
  });

  it('4T-002541 (M5): «Vorgabewert übernehmen» füllt die Datensätze und trägt fillDefault ein', async () => {
    const { wurzel, datei } = bereich();
    const hinzu = tabelleMit([
      ...FELDER.slice(0, 1),
      '    - name: isbn',
      '      default: x',
      ...FELDER.slice(1),
    ]);
    const s = strecke(wurzel, { knoepfe: [0, 0] });
    const antwort = await s.speichere(datei, hinzu);
    expect(antwort.definitionAusgefuehrt, JSON.stringify(antwort)).toBe(true);
    expect(lies(datei)).toContain('| Solaris\n| x\n| Lem\n');
    expect(lies(datei)).toContain('      after: title\n      fillDefault: true\n');
  });

  it('«Abbrechen» in der Vorschau speichert nichts', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel, { knoepfe: [0, 1] });
    expect(await s.speichere(datei, UMSORTIERT)).toEqual({
      ok: false,
      reason: 'definitionCanceled',
    });
    expect(lies(datei)).toBe(TABELLE);
    expect(belegeIn(datei)).toEqual([]);
  });

  it('weist der Auftrag ab, bleibt alles unverändert, und die Antwort nennt den Satz des geführten Wegs', async () => {
    const { wurzel, datei } = bereich();
    let aufrufe = 0;
    // Die Vorschau darf, die Ausführung nicht mehr (die Rolle ändert sich dazwischen).
    const rechte = async () => {
      aufrufe += 1;
      const satz = { create: true, update: true, delete: true, define: aufrufe < 2 };
      return { status: 'ready', rolle: 'gast', rechte: { Library: satz } };
    };
    const s = strecke(wurzel, { knoepfe: [0, 0], rechte });
    const antwort = await s.speichere(datei, UMSORTIERT);
    const grund = DE['database.fields.error.schemaNichtErlaubt'];
    expect(antwort).toEqual({ ok: false, error: grund, satz: grund });
    // Zweitblick Runde 2 (2026-12-10): Der Fehler-Dialog zeigt allein `satz`,
    // `error` geht nur ins Protokoll. Ohne `satz` stünde dort der Satz zum
    // unbekannten Fehler. Die Angabe ist hier von Hand gebaut, wie
    // `speicherFehlerAngabe` im Anzeige-Prozess sie bildet; dass diese Funktion
    // `satz` durchreicht, hält der Fall «reicht den Satz einer Abweisung an den
    // Fehler-Dialog durch» in renderer/speichern-unter-stiller-abbruch.test.js
    // fest (Zweitblick Runde 3 vom 2026-12-11).
    const { detail } = speicherFehlerInhalt(
      { pfad: datei, code: 'unknown', satz: antwort.satz, roh: antwort.error },
      (k) => DE[k] || k,
    );
    expect(detail).toBe(`${datei}\n${grund}`);
    expect(lies(datei)).toBe(TABELLE);
    expect(belegeIn(datei)).toEqual([]);
  });

  it('eine andere Datei mit ungespeichertem Stand verhindert das Ausführen, die Meldung nennt sie', async () => {
    const { wurzel, kopf, karte, text } = kartei();
    // Kopf-Datei UND Karteikarte tragen ungespeicherte Stände; ersetzt wird nur der der Kopf-Datei.
    const s = strecke(wurzel, { knoepfe: [1], ungespeichert: () => true });
    expect(await s.speichere(kopf, text.replace('name: born', 'name: birthDate'))).toEqual({
      ok: false,
      reason: 'definitionCanceled',
    });
    expect(s.fragen[0].buttons).toEqual([W('nurText'), W('abbrechen')]);
    expect(s.fragen[0].detail).toContain(
      DE['database.fields.error.schemaDateiUngespeichert'].replace(
        '{dateien}',
        path.join('Authors', 'Lem.md'),
      ),
    );
    expect(lies(karte)).toContain('born: 1921');
  });

  it('mehrere Änderungen: kein Ausführen, die Meldung nennt den Grund', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel, { knoepfe: [1] });
    await s.speichere(datei, UMSORTIERT.replace('name: title', 'name: titel'));
    expect(s.fragen[0].buttons).toEqual([W('nurText'), W('abbrechen')]);
    expect(s.fragen[0].detail).toContain(DE['database.textChange.notExecutable.mehrere']);
  });

  it('Kartei-Form, umbenannt: der Dateikopf der Karteikarte trägt den neuen Namen mit dem Wert', async () => {
    const { wurzel, kopf, karte, text } = kartei();
    const s = strecke(wurzel, { knoepfe: [0, 0] });
    const antwort = await s.speichere(kopf, text.replace('name: born', 'name: birthDate'));
    expect(antwort.definitionAusgefuehrt, JSON.stringify(s.fragen)).toBe(true);
    expect(lies(karte)).toContain('birthDate: 1921');
    expect(lies(kopf)).toContain('      op: renameField\n      from: born\n      to: birthDate\n');
  });
});

describe('Schema-Schritt ohne Rückfrage (4T-002539, E-E, O9, O17; 4T-002540 Schritt 3)', () => {
  const faelle = [
    [
      'addField',
      tabelleMit([...FELDER, '    - name: isbn', '      values:', '        - a', '        - b']),
    ],
    ['renameField', TABELLE.replace('name: pages', 'name: seiten')],
    ['deleteField', tabelleMit(FELDER.slice(0, 2))],
    ['changeType', TABELLE.replace('      type: number', '      type: string')],
    [
      'setRequired',
      TABELLE.replace('    - name: title', '    - name: title\n      required: true'),
    ],
  ];
  const N4_FELD = {
    addField: 'isbn',
    renameField: 'pages',
    deleteField: 'pages',
    changeType: 'pages',
    setRequired: 'title',
  };
  for (const [art, neu] of faelle) {
    it(`trägt beim Speichern einen Schritt ${art} ein und belegt aus dem Stand davor`, async () => {
      const { wurzel, datei } = bereich();
      // Fragt die Regel-Wirkung, antwortet «Speichern»; ein Ausführen wird nie angeboten.
      const s = strecke(wurzel, { knoepfe: [W('speichern')] });
      const antwort = await s.speichere(datei, neu);
      for (const f of s.fragen)
        expect(f.buttons.slice(-2)).toEqual([W('speichern'), W('abbrechen')]);
      expect(antwort.ok).toBe(true);
      const geschrieben = lies(datei);
      expect(geschrieben).toContain(`  schemaSteps:\n    - n: 1\n      op: ${art}\n`);
      expect(antwort.content).toBe(geschrieben);
      const belege = belegeIn(datei);
      expect(belege).toHaveLength(1);
      expect(belege[0].schritt).toBe(1);
      expect(belege[0].eintraege.map((e) => e.name)).not.toContain('schemaSteps');
      // N4: genau eine Änderung, der Beleg nennt ihre Art und ihr Feld.
      expect(belege[0].aenderung).toMatchObject({ art, feld: N4_FELD[art] });
    });
  }

  it('Kartei-Form, umsortiert: ein Schritt moveField ohne Rückfrage', async () => {
    const { wurzel } = bereich();
    const kopf = path.join(wurzel, 'K.md');
    const text = '---\ndb-table:\n  storage: cards\n  fields:\n    - name: a\n    - name: b\n---\n';
    fs.writeFileSync(kopf, text, 'utf8');
    const s = strecke(wurzel);
    await s.speichere(
      kopf,
      text.replace('    - name: a\n    - name: b', '    - name: b\n    - name: a'),
    );
    expect(s.fragen).toEqual([]);
    expect(lies(kopf)).toContain('      op: moveField\n      order:\n        - b\n        - a\n');
    // N4: «Reihenfolge geändert» in der Liste; die Art ohne einzelnes Feld.
    expect(belegeIn(kopf)[0].aenderung).toMatchObject({ art: 'moveField', feld: null });
  });

  it('mehrere Änderungen in fester Reihenfolge, der Beleg nennt erste und letzte Nummer', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel, { knoepfe: [0] });
    // Pflicht-Angabe, Typ-Wechsel und ein Feld am Ende: Die Schritte stehen in der
    // Reihenfolge der Erkennung, nicht der Zeilen.
    const neu = tabelleMit([
      '    - name: title',
      '      required: true',
      ...FELDER.slice(1, 3),
      '      type: string',
      '    - name: isbn',
    ]);
    await s.speichere(datei, neu);
    for (const f of s.fragen) expect(f.buttons).toEqual([W('speichern'), W('abbrechen')]);
    const text = lies(datei);
    const ops = [...text.matchAll(/ {6}op: (\w+)/g)].map((m) => m[1]);
    expect(ops).toEqual(['addField', 'changeType', 'setRequired']);
    expect(belegeIn(datei)[0]).toMatchObject({ schritt: 1, schrittBis: 3 });
    // N4: mehrere Änderungen bleiben bei der allgemeinen Art.
    expect(belegeIn(datei)[0].aenderung).toBeNull();
  });

  it('eine Änderung allein an weiteren Angaben bekommt Beleg, aber keinen Schritt', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel);
    const antwort = await s.speichere(
      datei,
      TABELLE.replace('  lastId: 2', '  lastId: 2\n  display: title'),
    );
    expect(lies(datei)).not.toContain('schemaSteps');
    expect(antwort.content).toBeUndefined();
    expect(belegeIn(datei)).toHaveLength(1);
  });

  it('«Nur den Text speichern» trägt nie einen Schritt ein', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel, { knoepfe: [1] });
    const antwort = await s.speichere(datei, UMSORTIERT);
    expect(antwort.definitionNurText).toBe(true);
    expect(lies(datei)).toBe(UMSORTIERT);
  });

  it('lässt sich kein Schritt eintragen, wird ohne Schritt gespeichert und belegt, mit Angabe', async () => {
    const fehlerhaft = TABELLE.replace('  lastId: 2', '  lastId: 2\n  schemaSteps: 5');
    const { wurzel, datei } = bereich(fehlerhaft);
    const s = strecke(wurzel);
    const neu = fehlerhaft.replace('name: pages', 'name: seiten');
    const antwort = await s.speichere(datei, neu);
    expect(antwort).toMatchObject({ ok: true, definitionOhneSchritt: true });
    expect(lies(datei)).toBe(neu);
    expect(belegeIn(datei)).toHaveLength(1);
    expect(belegeIn(datei)[0].schritt).toBeNull();
  });

  it('«Speichern unter» gibt den Stand mit Schritt als content zurück', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel);
    const antwort = await s.speichereUnter(TABELLE.replace('name: pages', 'name: seiten'));
    expect(antwort.ok).toBe(true);
    expect(antwort.content).toBe(lies(datei));
    expect(antwort.content).toContain('      op: renameField\n');
  });
});

// Nacharbeit N1 (Ausführungs-Entscheidung der steuernden Sitzung vom 2026-11-06):
// Ausführbar auch, wenn der Auftrag `key`, `display` oder Regeln selbst mitzieht.
describe('Ausführbarkeit bei mitgezogenen Angaben (4T-002539, N1)', () => {
  function karteiMitSchluessel(zusatz = '  key: name\n') {
    const { wurzel } = bereich();
    fs.mkdirSync(path.join(wurzel, 'Authors'));
    const kopf = path.join(wurzel, 'Authors', 'Authors.md');
    const text =
      '---\ndb-table:\n  storage: cards\n' +
      zusatz +
      '  fields:\n    - name: name\n    - name: born\n      type: number\n---\n';
    fs.writeFileSync(kopf, text, 'utf8');
    const karte = path.join(wurzel, 'Authors', 'Lem.md');
    fs.writeFileSync(karte, '---\ndb-record: r-00001\nname: Lem\nborn: 1921\n---\n', 'utf8');
    return { wurzel, kopf, karte, text };
  }

  it('(b) Umbenennen des Schlüssel-Feldes nur in der Feld-Liste: ausführbar, der Schlüssel zieht mit', async () => {
    const { wurzel, kopf, karte, text } = karteiMitSchluessel();
    const s = strecke(wurzel, { knoepfe: [0, 0] });
    const antwort = await s.speichere(
      kopf,
      text.replace('    - name: name', '    - name: fullName'),
    );
    expect(antwort.definitionAusgefuehrt, JSON.stringify(s.fragen)).toBe(true);
    expect(s.fragen[1].detail).toMatch(/Authors\.md: key/);
    expect(lies(kopf)).toContain('  key: fullName\n');
    expect(lies(karte)).toContain('fullName: Lem');
  });

  it('(a) Umbenennen mit im Text mitgezogenem Schlüssel: ausführbar', async () => {
    const { wurzel, kopf, text } = karteiMitSchluessel();
    const s = strecke(wurzel, { knoepfe: [0, 0] });
    const neu = text
      .replace('    - name: name', '    - name: fullName')
      .replace('  key: name', '  key: fullName');
    expect((await s.speichere(kopf, neu)).definitionAusgefuehrt).toBe(true);
    expect(lies(kopf)).toContain('  key: fullName\n');
  });

  it('Umbenennen samt fremder Änderung am Behälter: nicht ausführbar, Grund «daneben»', async () => {
    const { wurzel, kopf, text } = karteiMitSchluessel('');
    const s = strecke(wurzel, { knoepfe: [W('abbrechen')] });
    const neu = text
      .replace('    - name: born', '    - name: bornDate')
      .replace('  storage: cards\n', '  storage: cards\n  key: name\n');
    await s.speichere(kopf, neu);
    expect(s.fragen[0].buttons).toEqual([W('nurText'), W('abbrechen')]);
    expect(s.fragen[0].detail).toContain(DE['database.textChange.notExecutable.daneben']);
  });

  it('(b) Löschen eines Feldes der Anzeige-Form: ausführbar, die Vorschau nennt den Wegfall', async () => {
    const { wurzel, datei } = bereich(
      TABELLE.replace('  lastId: 2', '  lastId: 2\n  display: author'),
    );
    const s = strecke(wurzel, { knoepfe: [0, 0] });
    const neu = lies(datei).replace('    - name: author\n', '');
    const antwort = await s.speichere(datei, neu);
    expect(antwort.definitionAusgefuehrt, JSON.stringify(s.fragen)).toBe(true);
    expect(s.fragen[1].detail).toContain(DE['database.fields.delete.display']);
    expect(lies(datei)).not.toContain('display:');
    expect(lies(datei)).toContain('|- id="r-00001"\n| Solaris\n| 224\n');
  });
});

// Nacharbeit N2 (Ausführungs-Entscheidung der steuernden Sitzung vom 2026-11-06):
// «Als Schema-Änderung ausführen» auch in der Rückfrage wegen Regel-Wirkung.
describe('Ausführen in der Rückfrage wegen Regel-Wirkung (4T-002539, N2)', () => {
  const AM_ENDE = tabelleMit([...FELDER, '    - name: isbn']);

  it('ein am Ende ergänztes Feld bietet drei Wege; Ausführen ergänzt die Zellen ohne Befund', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel, { knoepfe: [0, 0] });
    const antwort = await s.speichere(datei, AM_ENDE);
    expect(s.fragen[0].buttons).toEqual([W('ausfuehren'), W('speichern'), W('abbrechen')]);
    expect(s.fragen[0]).toMatchObject({ defaultId: 2, cancelId: 2 });
    expect(s.fragen[0].detail).toContain(DE['database.textChange.executeNote']);
    expect(antwort.definitionAusgefuehrt).toBe(true);
    expect(lies(datei)).toContain('|- id="r-00001"\n| Solaris\n| Lem\n| 224\n|\n');
    // Kein Befund mehr: Ein erneutes Speichern derselben Definition fragt nicht.
    const nochmal = strecke(wurzel);
    expect((await nochmal.speichere(datei, lies(datei))).ok).toBe(true);
    expect(nochmal.fragen).toEqual([]);
  });

  it('«Speichern» schreibt wie bisher und trägt den Schritt ein', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel, { knoepfe: [W('speichern')] });
    await s.speichere(datei, AM_ENDE);
    expect(lies(datei)).toContain('      op: addField\n');
    expect(lies(datei)).toContain('| Solaris\n| Lem\n| 224\n|- id');
  });

  it('ein am Ende entferntes Feld: Ausführen entfernt die Zellen, der Beleg bewahrt die Werte', async () => {
    const { wurzel, datei } = bereich();
    const s = strecke(wurzel, { knoepfe: [0, 0] });
    const antwort = await s.speichere(datei, tabelleMit(FELDER.slice(0, 2)));
    expect(s.fragen[0].buttons[0]).toBe(W('ausfuehren'));
    expect(antwort.definitionAusgefuehrt).toBe(true);
    expect(lies(datei)).toContain('|- id="r-00001"\n| Solaris\n| Lem\n|- id');
    const belege = belegeIn(datei);
    expect(belege[0].werte.map((w) => w.wert)).toEqual(['224', '320']);
  });

  it('Regel-Wirkung durch eine Pflicht-Angabe allein: zwei Wege wie bisher, ohne Grund-Satz', async () => {
    const { wurzel, datei } = bereich(TABELLE.replace('| Le Guin', '| '));
    const s = strecke(wurzel, { knoepfe: [W('abbrechen')] });
    await s.speichere(
      datei,
      lies(datei).replace('    - name: author', '    - name: author\n      required: true'),
    );
    expect(s.fragen[0].buttons).toEqual([W('speichern'), W('abbrechen')]);
    expect(s.fragen[0].detail).not.toContain(DE['database.textChange.notExecutable.nichtGenau']);
  });

  it('N4: «Speichern» bei der Pflicht-Angabe belegt Art, Feld und die Zahl der Rückfrage', async () => {
    const { wurzel, datei } = bereich(TABELLE.replace('| Le Guin', '| '));
    const s = strecke(wurzel, { knoepfe: [W('speichern')] });
    await s.speichere(
      datei,
      lies(datei).replace('    - name: author', '    - name: author\n      required: true'),
    );
    expect(s.fragen[0].detail).toContain(
      DE['database.textChange.ruleImpact.one'].replace('{n}', '1'),
    );
    const [beleg] = belegeIn(datei);
    expect(beleg.aenderung).toMatchObject({ art: 'setRequired', feld: 'author' });
    expect(beleg.regelwidrig).toBe(1);
  });
});

// Nacharbeit N3 (Befund der steuernden Sitzung vom 2026-11-06): geteilte Tabellen.
// Der Reiter hält den zusammengesetzten Stand aller Teile; Rückfrage, Ausführen und
// Schritte müssen damit rechnen.
describe('Geteilte Tabelle: Rückfrage, Ausführen und Schritt (4T-002539, N3)', () => {
  const { planeZerlegung } = require('../../src/shared/document-split.js');
  const { teilungsOptionen } = require('../../src/main/documents/teilungs-optionen.js');
  const { readStateForSave } = require('../../src/main/documents/document-parts-io.js');

  function geteilt(leer = 0) {
    const zeilen = [
      '---',
      'db-table:',
      '  lastId: 30',
      '  fields:',
      '    - name: title',
      '    - name: author',
      '    - name: pages',
      '      type: number',
      '---',
      '',
      '```perspective-records',
    ];
    for (let i = 1; i <= 30; i++)
      zeilen.push(
        `|- id="r-${String(i).padStart(5, '0')}"`,
        `| Titel ${i}`,
        i === leer ? '| ' : `| Autor ${i}`,
        `| ${100 + i}`,
      );
    zeilen.push('```', '');
    const text = zeilen.join('\n');
    const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-textausf-geteilt-'));
    tmpDirs.push(wurzel);
    const plan = planeZerlegung({
      text,
      base: 'Gross',
      schwelle: 500,
      bestand: [],
      segmentFelder: teilungsOptionen(text).segmentFelder,
    });
    expect(plan.teile.length).toBeGreaterThanOrEqual(3);
    const pfade = plan.teile.map((t) => {
      const p = path.join(wurzel, `${t.basename}.md`);
      fs.writeFileSync(p, t.text, 'utf8');
      return p;
    });
    return { wurzel, kopf: pfade[0], segmente: pfade.slice(1) };
  }

  const kennungen = (text) => [...text.matchAll(/\|- id="(r-\d+)"/g)].map((m) => m[1]);

  it('die Rückfrage zählt die Datensätze aller Segmente je einmal, im neuen Stand', async () => {
    // r-00029 (Folge-Segment) hat keinen Autor und wird im Editor gelöscht: Er zählt nicht mehr.
    const { wurzel, kopf } = geteilt(29);
    const zusammen = (await readStateForSave(kopf)).text;
    // Je ein Datensatz im Kopf-Teil und im letzten Segment verliert seinen Autor.
    const neu = zusammen
      .replace('|- id="r-00029"\n| Titel 29\n| \n| 129\n', '')
      .replace('    - name: author\n', '    - name: author\n      required: true\n')
      .replace('| Autor 1\n', '| \n')
      .replace('| Autor 30\n', '| \n');
    const s = strecke(wurzel, { knoepfe: [W('abbrechen')] });
    expect(await s.speichere(kopf, neu)).toEqual({ ok: false, reason: 'definitionCanceled' });
    expect(s.fragen[0].detail).toBe(DE['database.textChange.ruleImpact.other'].replace('{n}', '2'));
  });

  it('Ausführen beim Umsortieren liefert den zusammengesetzten Stand, alle Segmente umgeschrieben', async () => {
    const { wurzel, kopf, segmente } = geteilt();
    const zusammen = (await readStateForSave(kopf)).text;
    const neu = zusammen.replace(
      '    - name: author\n    - name: pages\n      type: number\n',
      '    - name: pages\n      type: number\n    - name: author\n',
    );
    const s = strecke(wurzel, { knoepfe: [0, 0], ungespeichert: (p) => p === kopf });
    const antwort = await s.speichere(kopf, neu);
    expect(antwort.definitionAusgefuehrt, JSON.stringify(s.fragen)).toBe(true);
    const nachher = await readStateForSave(kopf);
    expect(antwort.content).toBe(nachher.text);
    const ids = kennungen(antwort.content);
    expect(ids).toHaveLength(30);
    expect(new Set(ids).size).toBe(30);
    expect(antwort.content).toContain('|- id="r-00001"\n| Titel 1\n| 101\n| Autor 1\n');
    expect(fs.readFileSync(segmente[segmente.length - 1], 'utf8')).toContain(
      '|- id="r-00030"\n| Titel 30\n| 130\n| Autor 30\n',
    );
  });

  it('Speichern mit Schritt ohne Rückfrage lässt die Folge-Segmente unberührt', async () => {
    const { wurzel, kopf, segmente } = geteilt();
    const vorher = segmente.map((p) => fs.readFileSync(p, 'utf8'));
    const zusammen = (await readStateForSave(kopf)).text;
    const neu = zusammen.replace(
      '    - name: title\n',
      '    - name: title\n      required: true\n',
    );
    const s = strecke(wurzel);
    const antwort = await s.speichere(kopf, neu);
    expect(s.fragen).toEqual([]);
    expect(antwort.ok).toBe(true);
    expect(fs.readFileSync(kopf, 'utf8')).toContain('      op: setRequired\n');
    expect(segmente.map((p) => fs.readFileSync(p, 'utf8'))).toEqual(vorher);
    expect(antwort.content).toBe((await readStateForSave(kopf)).text);
  });
});
