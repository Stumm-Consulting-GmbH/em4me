// 4T-002539 (Epic 3E-000267, F2 A, F9 A, O6): Prüffälle der Rückfrage beim
// Speichern einer im Text geänderten Tabellen-Definition und ihres Einbaus in den
// Speicher-Kanal (`file:save`, `file:saveAs`).
//
// Geprüft wird an der realen Konstellation: echter Datei-Ordner, echter
// Schreibweg des Kanals, echte Erkennung, echte Zählung der regelwidrigen
// Datensätze über den gelesenen Bestand und echter Beleg-Schritt. Ersetzt sind
// allein das Meldungs-Fenster (es antwortet mit dem Knopf, den der Fall wählt)
// und die Sicht des Index.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const {
  erzeugeDefinitionsRueckfrage,
} = require('../../src/main/database/definitions-rueckfrage.js');
const {
  erzeugeDefinitionsBelegBeimSpeichern,
  deuteDefinitionsBeleg,
} = require('../../src/main/database/definitions-beleg.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { belegPfadFuer } = require('../../src/main/database/change-log.js');
const { leseBelege } = require('../../src/shared/database/change-record.js');
const DE = require('../../src/i18n/fragments/de/database.json');
// Der Definitions-Schutz hängt seit dem Nachzug auf 1.164.0 am Schreib-Baustein
// (`setzeDefinitionsPruefung`, wie in wiring.js), nicht mehr an den Kanälen.
const { setzeDefinitionsPruefung } = require('../../src/main/documents/schreib-reihe.js');
const {
  erzeugeDefinitionsSchutz,
  mitBereichsWurzel,
} = require('../../src/main/database/definitions-schutz.js');

const KOPF = ['---', 'db-table:', '  lastId: 2', '  fields:'];
const FELDER = [
  '    - name: title',
  '      label: Title',
  '    - name: author',
  '      label: Author',
  '    - name: pages',
  '      type: number',
  '      label: Pages',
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
  '| ',
  '| 320',
  '```',
  '',
];
const TABELLE = [...KOPF, ...FELDER, ...RUMPF].join('\n');
// pages vor author: Die Zellen der Datensätze rückten in andere Felder.
const UMSORTIERT = [
  ...KOPF,
  ...FELDER.slice(0, 2),
  ...FELDER.slice(4),
  ...FELDER.slice(2, 4),
  ...RUMPF,
].join('\n');
// author wird Pflicht-Angabe; der zweite Datensatz hat dort keinen Wert.
const PFLICHT = TABELLE.replace('      label: Author', '      label: Author\n      required: true');

let tmpDirs = [];
afterEach(() => {
  setzeDefinitionsPruefung(null);
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
  tmpDirs = [];
});

function ordner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-defrueckfrage-'));
  tmpDirs.push(dir);
  return dir;
}

function tabellenDatei(text = TABELLE) {
  const dir = ordner();
  const datei = path.join(dir, 'Library.md');
  fs.writeFileSync(datei, text, 'utf8');
  return { dir, datei };
}

// Das Meldungs-Fenster: schreibt jede Frage mit und antwortet mit `knopf`.
function fenster(knopf) {
  const fragen = [];
  const frage = async (_fenster, optionen) => {
    fragen.push(optionen);
    return { response: knopf };
  };
  return { fragen, frage };
}

function rueckfrageMit(dir, frage, { aktiv = true, sichtAufrufe = null } = {}) {
  return erzeugeDefinitionsRueckfrage({
    tabellenSicht: () => {
      if (sichtAufrufe) sichtAufrufe.n += 1;
      return { status: 'ready', sicht: null, meta: { wurzel: dir } };
    },
    erweiterungAktiv: () => aktiv,
    frage,
    t: (_fenster, key) => DE[key] || key,
  });
}

function belegSchritt(dir) {
  return erzeugeDefinitionsBelegBeimSpeichern({
    tabellenSicht: () => ({ status: 'ready', meta: { wurzel: dir } }),
    sperrVerwaltung: erzeugeSperrVerwaltung({ leseKonfig: async () => undefined }),
    erweiterungAktiv: () => true,
    jetzt: () => '2026-11-06T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
  });
}

function belegeIn(datei) {
  const pfad = belegPfadFuer(datei);
  return fs.existsSync(pfad) ? leseBelege(fs.readFileSync(pfad, 'utf8')).belege : [];
}

function kanaele({ rueckfrage, schutz, beleg, ziel = null }) {
  const handlers = new Map();
  setzeDefinitionsPruefung(schutz || (async () => ({ abgewiesen: false, lage: 'erlaubt' })));
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: { showSaveDialog: async () => ({ canceled: false, filePath: ziel }) },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_win, k) => DE[k] || k,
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
    speichere: (pfad, text, opts = {}) =>
      handlers.get('file:save')({ sender: { id: 1 } }, pfad, text, opts),
    speichereUnter: (text) => handlers.get('file:saveAs')({ sender: { id: 1 } }, ziel, text),
  };
}

const KNOPF_NUR_TEXT = 0;
const KNOPF_ABBRECHEN = 1;

describe('Rückfrage bei verschiebender Änderung in der Tabellen-Form (4T-002539, AK3)', () => {
  it('fragt vor dem Schreiben mit «Nur den Text speichern» und «Abbrechen», Vorgabe Abbrechen', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_ABBRECHEN);
    const { speichere } = kanaele({
      rueckfrage: rueckfrageMit(dir, frage),
      beleg: belegSchritt(dir),
    });
    const antwort = await speichere(datei, UMSORTIERT);
    expect(antwort).toEqual({ ok: false, reason: 'definitionCanceled' });
    expect(fragen).toHaveLength(1);
    expect(fragen[0].buttons).toEqual([
      DE['database.textChange.weg.nurText'],
      DE['database.textChange.weg.abbrechen'],
    ]);
    expect(fragen[0]).toMatchObject({ defaultId: 1, cancelId: 1, type: 'warning' });
    expect(fragen[0].message).toContain('«Library»');
    expect(fragen[0].detail).toContain('Reihenfolge der Felder geändert: title, pages, author');
    expect(fragen[0].detail).toContain(DE['database.textChange.textOnlyNote']);
    // «Abbrechen»: nichts geschrieben, kein Beleg.
    expect(fs.readFileSync(datei, 'utf8')).toBe(TABELLE);
    expect(belegeIn(datei)).toEqual([]);
  });

  it('«Nur den Text speichern» schreibt samt Beleg und meldet es im Ergebnis', async () => {
    const { dir, datei } = tabellenDatei();
    const { frage } = fenster(KNOPF_NUR_TEXT);
    const { speichere } = kanaele({
      rueckfrage: rueckfrageMit(dir, frage),
      beleg: belegSchritt(dir),
    });
    const antwort = await speichere(datei, UMSORTIERT);
    expect(antwort).toMatchObject({ ok: true, definitionNurText: true });
    expect(fs.readFileSync(datei, 'utf8')).toBe(UMSORTIERT);
    expect(belegeIn(datei)).toHaveLength(1);
    expect(fs.readFileSync(datei, 'utf8')).not.toContain('schemaSteps');
    // N4: Die Daten sind nicht angepasst; der Beleg bleibt bei der allgemeinen Art.
    expect(deuteDefinitionsBeleg(belegeIn(datei)[0]).aenderung).toBeNull();
  });

  it('nennt Verschiebung und Zahl der regelwidrigen Datensätze in einem Fenster (F9 A)', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_ABBRECHEN);
    const { speichere } = kanaele({ rueckfrage: rueckfrageMit(dir, frage) });
    // Nach dem Umsortieren stünde «Lem» im Zahl-Feld pages: Datensatz r-00001 wird regelwidrig.
    await speichere(datei, UMSORTIERT);
    expect(fragen).toHaveLength(1);
    expect(fragen[0].detail).toContain('Reihenfolge der Felder geändert');
    expect(fragen[0].detail).toContain(
      DE['database.textChange.ruleImpact.one'].replace('{n}', '1'),
    );
  });
});

describe('Rückfrage in der Kartei-Form (4T-002539, AK3)', () => {
  function kartei() {
    const dir = ordner();
    fs.mkdirSync(path.join(dir, 'Authors'));
    const datei = path.join(dir, 'Authors', 'Authors.md');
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
    fs.writeFileSync(datei, text, 'utf8');
    fs.writeFileSync(
      path.join(dir, 'Authors', 'Lem.md'),
      ['---', 'db-record: r-00001', 'name: Lem', 'born: 1921', '---', ''].join('\n'),
      'utf8',
    );
    return { dir, datei, text };
  }

  it('fragt bei einem im Text umbenannten Feld und speichert bei «Abbrechen» nichts', async () => {
    const { dir, datei, text } = kartei();
    const { fragen, frage } = fenster(KNOPF_ABBRECHEN);
    const { speichere } = kanaele({ rueckfrage: rueckfrageMit(dir, frage) });
    const antwort = await speichere(datei, text.replace('name: born', 'name: birthDate'));
    expect(antwort).toEqual({ ok: false, reason: 'definitionCanceled' });
    expect(fragen[0].detail).toContain('Feld «born» umbenannt in «birthDate»');
    expect(fs.readFileSync(datei, 'utf8')).toBe(text);
  });

  it('fragt nicht, wenn sich allein die Schreibung ändert', async () => {
    const { dir, datei, text } = kartei();
    const { fragen, frage } = fenster(KNOPF_ABBRECHEN);
    const { speichere } = kanaele({
      rueckfrage: rueckfrageMit(dir, frage),
      beleg: belegSchritt(dir),
    });
    expect((await speichere(datei, text.replace('name: born', 'name: Born'))).ok).toBe(true);
    expect(fragen).toEqual([]);
    // N4: gespeichert mit Schritt, der Beleg nennt Art, alten und neuen Namen.
    const beleg = deuteDefinitionsBeleg(belegeIn(datei)[0]);
    expect(beleg.aenderung).toEqual({ art: 'renameField', feld: 'born', neuerName: 'Born' });
    expect(beleg.schritt).toBe(1);
  });
});

describe('Rückfrage bei Regel-Wirkung ohne Verschiebung (4T-002539, AK5, F9 A)', () => {
  it('nennt die Zahl der betroffenen Datensätze mit «Speichern» und «Abbrechen»', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(0);
    const { speichere } = kanaele({
      rueckfrage: rueckfrageMit(dir, frage),
      beleg: belegSchritt(dir),
    });
    const antwort = await speichere(datei, PFLICHT);
    expect(fragen).toHaveLength(1);
    expect(fragen[0].buttons).toEqual([
      DE['database.textChange.weg.speichern'],
      DE['database.textChange.weg.abbrechen'],
    ]);
    expect(fragen[0].detail).toBe(DE['database.textChange.ruleImpact.one'].replace('{n}', '1'));
    expect(antwort.ok).toBe(true);
    expect(antwort.definitionNurText).toBeUndefined();
    // Teil B (E-E): «Speichern» trägt den Schritt der Pflicht-Angabe ein.
    expect(fs.readFileSync(datei, 'utf8')).toBe(
      PFLICHT.replace(
        '      label: Pages\n',
        '      label: Pages\n  schemaSteps:\n    - n: 1\n      op: setRequired\n      field: author\n',
      ),
    );
    // N4: Der Beleg trägt Art, Feld und dieselbe Zahl wie die Rückfrage.
    const beleg = deuteDefinitionsBeleg(belegeIn(datei)[0]);
    expect(beleg.aenderung).toMatchObject({ art: 'setRequired', feld: 'author' });
    expect(beleg.regelwidrig).toBe(1);
  });

  it('speichert bei «Abbrechen» nichts', async () => {
    const { dir, datei } = tabellenDatei();
    const { frage } = fenster(KNOPF_ABBRECHEN);
    const { speichere } = kanaele({ rueckfrage: rueckfrageMit(dir, frage) });
    expect(await speichere(datei, PFLICHT)).toEqual({ ok: false, reason: 'definitionCanceled' });
    expect(fs.readFileSync(datei, 'utf8')).toBe(TABELLE);
  });
});

describe('Keine Rückfrage, wo nichts verschoben wird (4T-002539, AK4)', () => {
  it('speichert eine geänderte Beschriftung ohne Rückfrage und belegt sie', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_ABBRECHEN);
    const { speichere } = kanaele({
      rueckfrage: rueckfrageMit(dir, frage),
      beleg: belegSchritt(dir),
    });
    const neu = TABELLE.replace('label: Pages', 'label: Seiten');
    expect((await speichere(datei, neu)).ok).toBe(true);
    expect(fragen).toEqual([]);
    expect(belegeIn(datei)).toHaveLength(1);
  });

  it('kostet ohne geänderte Definition nichts: keine Sicht, keine Erkennung, keine Frage', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_ABBRECHEN);
    const sichtAufrufe = { n: 0 };
    const { speichere } = kanaele({ rueckfrage: rueckfrageMit(dir, frage, { sichtAufrufe }) });
    const eingerueckt = TABELLE.replace('  lastId: 2', '  lastId:   2').replace(
      'Library\n',
      'Bibliothek\n',
    );
    expect((await speichere(datei, eingerueckt)).ok).toBe(true);
    // Ein Datensatz ohne Wert in einer Pflicht-Spalte gibt es hier nicht: Auch die
    // Datensatz-Änderung allein fragt nicht.
    expect((await speichere(datei, eingerueckt.replace('| 320', '| 321'))).ok).toBe(true);
    expect(fragen).toEqual([]);
    expect(sichtAufrufe.n).toBe(0);
  });

  it('fragt nicht, wenn der Schutz das Speichern abweist (AK5 der Story)', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_NUR_TEXT);
    const schutz = async () => ({
      abgewiesen: true,
      code: 'defineNichtErlaubt',
      art: 'tabelle',
      tabelle: 'Library',
      rolle: 'gast',
    });
    const { speichere } = kanaele({ rueckfrage: rueckfrageMit(dir, frage), schutz });
    const antwort = await speichere(datei, UMSORTIERT);
    expect(antwort).toMatchObject({ ok: false, code: 'defineNichtErlaubt' });
    expect(fragen).toEqual([]);
    expect(fs.readFileSync(datei, 'utf8')).toBe(TABELLE);
  });

  it('erkennt und fragt im Aus-Zustand der Erweiterung «Datenbank» nichts', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_ABBRECHEN);
    const { speichere } = kanaele({ rueckfrage: rueckfrageMit(dir, frage, { aktiv: false }) });
    expect((await speichere(datei, UMSORTIERT, { hintergrund: true })).ok).toBe(true);
    expect((await speichere(datei, TABELLE)).ok).toBe(true);
    expect(fragen).toEqual([]);
  });
});

describe('Zurückhalten im automatischen Speichern (4T-002539, O6)', () => {
  it('schreibt eine geänderte Definition im Hintergrund nicht und fragt nicht', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_NUR_TEXT);
    const { speichere } = kanaele({ rueckfrage: rueckfrageMit(dir, frage) });
    for (const neu of [UMSORTIERT, TABELLE.replace('label: Pages', 'label: Seiten')]) {
      expect(await speichere(datei, neu, { hintergrund: true })).toEqual({
        ok: false,
        reason: 'definitionPending',
      });
    }
    expect(fragen).toEqual([]);
    expect(fs.readFileSync(datei, 'utf8')).toBe(TABELLE);
  });

  it('speichert im Hintergrund weiter, was die Definition nicht ändert', async () => {
    const { dir, datei } = tabellenDatei();
    const { frage } = fenster(KNOPF_NUR_TEXT);
    const { speichere } = kanaele({ rueckfrage: rueckfrageMit(dir, frage) });
    const neu = TABELLE.replace('| 320', '| 321');
    expect((await speichere(datei, neu, { hintergrund: true })).ok).toBe(true);
    expect(fs.readFileSync(datei, 'utf8')).toBe(neu);
  });
});

describe('Rückfrage in «Speichern unter» (4T-002539)', () => {
  it('fragt gegen den Stand des Ziels und speichert bei «Abbrechen» nichts', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_ABBRECHEN);
    const { speichereUnter } = kanaele({ rueckfrage: rueckfrageMit(dir, frage), ziel: datei });
    expect(await speichereUnter(UMSORTIERT)).toEqual({ ok: false, reason: 'definitionCanceled' });
    expect(fragen).toHaveLength(1);
    expect(fs.readFileSync(datei, 'utf8')).toBe(TABELLE);
  });

  it('meldet «Nur den Text speichern» im Ergebnis', async () => {
    const { dir, datei } = tabellenDatei();
    const { frage } = fenster(KNOPF_NUR_TEXT);
    const { speichereUnter } = kanaele({ rueckfrage: rueckfrageMit(dir, frage), ziel: datei });
    expect(await speichereUnter(UMSORTIERT)).toMatchObject({ ok: true, definitionNurText: true });
  });
});

describe('Rückfrage: Aufbau (4T-002539)', () => {
  it('verlangt Fenster und Übersetzung', () => {
    expect(() => erzeugeDefinitionsRueckfrage({})).toThrow(TypeError);
  });

  it('meldet ohne Frage eine verschiebende Änderung für das Ersetzen im Bereich', async () => {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(KNOPF_NUR_TEXT);
    const rf = rueckfrageMit(dir, frage);
    const auftrag = { pfad: datei, alterText: TABELLE, ohneFrage: true };
    expect(await rf({ ...auftrag, neuerText: UMSORTIERT })).toEqual({ lage: 'verschiebend' });
    // N4: Die Pflicht-Angabe allein bringt die Zahl der regelwidrigen Datensätze mit.
    expect(await rf({ ...auftrag, neuerText: PFLICHT })).toMatchObject({
      lage: 'frei',
      schritte: [1],
      regelwidrig: 1,
    });
    // Mehrere Änderungen: nicht gezählt.
    const zwei = PFLICHT.replace('label: Pages', 'label: Pages\n      required: true');
    expect((await rf({ ...auftrag, neuerText: zwei })).regelwidrig).toBeUndefined();
    expect(fragen).toEqual([]);
  });
});

// Zug 3E-000406, Nachzug auf 1.164.0: Rückfrage und Beleg beider Speicher-Wege in
// der Anordnung des Programms. Die Fälle oben hängen am Baustein einen Schutz
// ein, der stets erlaubt; hier ist es der echte Schutz, eingehängt wie in
// wiring.js, zusammen mit der echten Rückfrage und dem echten Beleg. Nachgebaut
// sind allein die Rechte-Funktion des Schutzes und das Meldungs-Fenster.
describe('Rückfrage und Beleg mit dem echten Schutz am Schreib-Baustein (Zug 3E-000406, Nachzug 1.164.0)', () => {
  // `urteile.n` zählt die Urteile über eine geänderte Definition: Nur dafür liest
  // der Schutz die Rechte.
  function verdrahtet(knopf, { define = true } = {}) {
    const { dir, datei } = tabellenDatei();
    const { fragen, frage } = fenster(knopf);
    const urteile = { n: 0 };
    const schutz = erzeugeDefinitionsSchutz({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: dir } }),
      rechteFuer: async () => {
        urteile.n += 1;
        return { status: 'ready', rolle: 'assistant', rechte: { Library: { define } } };
      },
      erweiterungAktiv: () => true,
    });
    const wege = kanaele({
      rueckfrage: rueckfrageMit(dir, frage),
      schutz: mitBereichsWurzel(schutz, () => [dir]),
      beleg: belegSchritt(dir),
      ziel: datei,
    });
    return { datei, fragen, urteile, wege };
  }

  const WEGE = [
    ['Speichern', (wege, datei, text) => wege.speichere(datei, text)],
    ['Speichern unter', (wege, _datei, text) => wege.speichereUnter(text)],
  ];

  it.each(WEGE)('%s: «Abbrechen» schreibt nichts und belegt nichts', async (_name, schreibe) => {
    const { datei, fragen, urteile, wege } = verdrahtet(KNOPF_ABBRECHEN);
    expect(await schreibe(wege, datei, UMSORTIERT)).toEqual({
      ok: false,
      reason: 'definitionCanceled',
    });
    expect(fragen).toHaveLength(1);
    expect(fs.readFileSync(datei, 'utf8')).toBe(TABELLE);
    expect(belegeIn(datei)).toEqual([]);
    // Ein Urteil, vorab und vor der Frage; das Schreiben im Baustein wurde nie erreicht.
    expect(urteile.n).toBe(1);
  });

  it.each(WEGE)(
    '%s: «Nur den Text speichern» schreibt über den Baustein und belegt genau einmal',
    async (_name, schreibe) => {
      const { datei, fragen, urteile, wege } = verdrahtet(KNOPF_NUR_TEXT);
      expect(await schreibe(wege, datei, UMSORTIERT)).toMatchObject({
        ok: true,
        definitionNurText: true,
      });
      expect(fragen).toHaveLength(1);
      expect(fs.readFileSync(datei, 'utf8')).toBe(UMSORTIERT);
      expect(belegeIn(datei)).toHaveLength(1);
      // Zwei Urteile: vorab vor der Frage und im Baustein unmittelbar vor dem Schreiben.
      expect(urteile.n).toBe(2);
    },
  );

  // Gegenstück: Weist der echte Schutz ab, wird auf beiden Wegen nicht gefragt,
  // nicht geschrieben und nicht belegt.
  it.each(WEGE)(
    '%s: ohne die Erlaubnis define keine Frage und kein Beleg',
    async (_name, schreibe) => {
      const { datei, fragen, wege } = verdrahtet(KNOPF_NUR_TEXT, { define: false });
      const antwort = await schreibe(wege, datei, UMSORTIERT);
      expect(antwort).toMatchObject({ ok: false, code: 'defineNichtErlaubt' });
      expect(fragen).toEqual([]);
      expect(fs.readFileSync(datei, 'utf8')).toBe(TABELLE);
      expect(belegeIn(datei)).toEqual([]);
    },
  );
});
