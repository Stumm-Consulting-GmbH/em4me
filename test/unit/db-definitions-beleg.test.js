// 4T-002400 (Epic 3E-000267, F2 A, F8 B, S7, E10.1, E10.16): Prüffälle des
// gemeinsamen Erzeugers des Definitions-Belegs.
//
// Geprüft wird an der realen Konstellation: echte Sperr-Verwaltung des
// Prozesses, echter Zähler der Vorgangs-Kennung und echte Beleg-Datei in einem
// Wegwerf-Bereich unter dem Temp-Ordner. Nur Zeitpunkt und Herkunft kommen über
// Nähte, damit die Fälle keinen echten Zeitpunkt und keinen echten
// Anmeldenamen vergleichen müssen.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  ANGABE_PRAEFIX,
  BELEG_CODES,
  definitionsEintraege,
  baueDefinitionsBeleg,
  deuteDefinitionsBeleg,
  schreibeDefinitionsBeleg,
  erzeugeDefinitionsBelegBeimSpeichern,
} = require('../../src/main/database/definitions-beleg.js');
const { leseBelege, ART_DEFINITION } = require('../../src/shared/database/change-record.js');
const { belegPfadFuer } = require('../../src/main/database/change-log.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { registerDatabaseSchemaIpc } = require('../../src/main/ipc/database-schema.js');
const { datenbankBruecke } = require('../../src/main/preload-datenbank.js');

const TABELLE = [
  '---',
  'title: Library',
  'db-table:',
  '  name: Library',
  '  fields:',
  '    - name: title',
  '      type: string',
  '      label: Title',
  '    - name: pages',
  '      type: number',
  '      label: Pages',
  '  key: title',
  '  lastId: 1',
  '---',
  '',
  '# Library',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| 224',
  '```',
  '',
].join('\n');

const ZEIT = '2026-11-04T10:00:00Z';
const HERKUNFT = () => ({ benutzer: 'anna', rechner: 'pc-1' });

const ersetze = (text, alt, neu) => {
  expect(text).toContain(alt);
  return text.replace(alt, neu);
};

let tmpDirs = [];
afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-defbeleg-'));
  tmpDirs.push(wurzel);
  return wurzel;
}

function verwaltung() {
  return erzeugeSperrVerwaltung({ leseKonfig: async () => undefined });
}

describe('Definitions-Beleg: die Einträge einer geänderten Definition (4T-002400, S7)', () => {
  it('nennt eine geänderte Beschriftung als einen Eintrag mit altem und neuem Stand', () => {
    const neu = ersetze(TABELLE, 'label: Pages', 'label: Number of pages');
    const eintraege = definitionsEintraege(TABELLE, neu);
    expect(eintraege).toHaveLength(1);
    expect(eintraege[0].name).toBe('pages');
    expect(eintraege[0].alt).toMatch(/^2: \{.*"label":"Pages".*\}$/);
    expect(eintraege[0].neu).toMatch(/^2: \{.*"label":"Number of pages".*\}$/);
    // Je Stand eine Zeile.
    expect(eintraege[0].alt).not.toContain('\n');
  });

  it('ergibt bei anderer Einrückung, Reihenfolge der Angaben und neuem lastId keinen Eintrag', () => {
    const umgeformt = TABELLE.replace(
      '    - name: pages\n      type: number\n      label: Pages',
      '    - label: Pages\n      name: pages\n      type: number',
    ).replace('  lastId: 1', '  lastId: 7');
    expect(umgeformt).not.toBe(TABELLE);
    expect(definitionsEintraege(TABELLE, umgeformt)).toEqual([]);
  });

  it('unterscheidet hinzugefügtes, entferntes und verschobenes Feld und eine Angabe', () => {
    const hinzu = ersetze(
      TABELLE,
      '  key: title',
      '    - name: year\n      type: number\n  key: title',
    );
    expect(definitionsEintraege(TABELLE, hinzu)).toEqual([
      { name: 'year', alt: null, neu: '3: {"name":"year","type":"number"}' },
    ]);
    const weg = ersetze(TABELLE, '    - name: pages\n      type: number\n      label: Pages\n', '');
    expect(definitionsEintraege(TABELLE, weg)).toEqual([
      { name: 'pages', alt: expect.stringMatching(/^2: /), neu: null },
    ]);
    const getauscht = TABELLE.replace(
      '    - name: title\n      type: string\n      label: Title\n    - name: pages\n      type: number\n      label: Pages',
      '    - name: pages\n      type: number\n      label: Pages\n    - name: title\n      type: string\n      label: Title',
    );
    expect(definitionsEintraege(TABELLE, getauscht).map((e) => e.name)).toEqual(['title', 'pages']);
    const schluessel = ersetze(TABELLE, '  key: title', '  key: pages');
    expect(definitionsEintraege(TABELLE, schluessel)).toEqual([
      { name: `${ANGABE_PRAEFIX}key`, alt: '"title"', neu: '"pages"' },
    ]);
  });

  it('führt einen fehlenden oder entfernten Behälter als Ganzes', () => {
    const eintraege = definitionsEintraege(null, TABELLE);
    expect(eintraege).toEqual([{ name: 'db-table', alt: null, neu: expect.any(String) }]);
    expect(eintraege[0].neu).not.toContain('lastId');
  });
});

describe('Definitions-Beleg: Gestalt im Format (4T-002400, S7, F8 B)', () => {
  const EINTRAG = {
    name: 'pages',
    alt: '2: {"name":"pages"}',
    neu: '2: {"label":"P","name":"pages"}',
  };

  it('ist ein Beleg der Art definition ohne Kennung, mit Zahl der Datensätze und Schritt', () => {
    const { beleg, text } = baueDefinitionsBeleg({
      eintraege: [EINTRAG],
      vorgang: 7,
      zeitpunkt: ZEIT,
      herkunft: HERKUNFT(),
      datensaetze: 12,
      schritt: 3,
    });
    expect(beleg.art).toBe(ART_DEFINITION);
    expect(beleg.id).toBeNull();
    expect(text).toContain('kind="definition"');
    expect(text).toContain('tx="7"');
    expect(text).toContain('records="12"');
    expect(text).toContain('step="3"');
    // Ein Leser ohne Kenntnis der Erweiterung liest ihn unbeschädigt weiter.
    const { belege, befunde } = leseBelege(text);
    expect(befunde).toEqual([]);
    expect(belege[0]).toMatchObject({
      art: 'definition',
      id: null,
      benutzer: 'anna',
      rechner: 'pc-1',
    });
    expect(belege[0].felder).toEqual([EINTRAG]);
    const gedeutet = deuteDefinitionsBeleg(belege[0]);
    expect(gedeutet).toMatchObject({ datensaetze: 12, schritt: 3, werte: [] });
    expect(gedeutet.eintraege).toEqual([{ name: 'pages', art: 'geaendert', angabe: false }]);
  });

  it('hält auf Verlangen die entfernten Werte je Datensatz fest (F8 B)', () => {
    const { text } = baueDefinitionsBeleg({
      eintraege: [{ name: 'pages', alt: '2: {"name":"pages"}', neu: null }],
      vorgang: 8,
      zeitpunkt: ZEIT,
      herkunft: HERKUNFT(),
      datensaetze: 2,
      entfernteWerte: [
        { kennung: 'r-00001', feld: 'pages', wert: '224' },
        { kennung: 'r-00002', feld: 'pages', wert: 'zwei\nZeilen' },
      ],
    });
    expect(text).toContain('values="2"');
    const { belege, befunde } = leseBelege(text);
    expect(befunde).toEqual([]);
    expect(belege[0].felder).toHaveLength(3);
    const gedeutet = deuteDefinitionsBeleg(belege[0]);
    expect(gedeutet.eintraege).toEqual([{ name: 'pages', art: 'entfernt', angabe: false }]);
    expect(gedeutet.werte).toEqual([
      { kennung: 'r-00001', feld: 'pages', wert: '224' },
      { kennung: 'r-00002', feld: 'pages', wert: 'zwei\nZeilen' },
    ]);
  });

  it('deutet eine Angabe des Behälters als Angabe und lässt ohne Datensätze records weg', () => {
    const { text } = baueDefinitionsBeleg({
      eintraege: [{ name: `${ANGABE_PRAEFIX}key`, alt: '"title"', neu: '"pages"' }],
      vorgang: 1,
      zeitpunkt: ZEIT,
    });
    expect(text).not.toContain('records=');
    const gedeutet = deuteDefinitionsBeleg(leseBelege(text).belege[0]);
    expect(gedeutet.eintraege).toEqual([{ name: 'key', art: 'geaendert', angabe: true }]);
    expect(gedeutet.datensaetze).toBeNull();
  });

  // 4T-002536 (Epic 3E-000267, F7 A): Ein Typ-Wechsel nennt beide Typen und die
  // Zahl der im neuen Typ ungültigen Werte, diese auch, wenn sie null ist.
  it('hält beim Typ-Wechsel alten und neuen Typ und die Zahl ungültiger Werte fest', () => {
    for (const ungueltig of [0, 4]) {
      const { text } = baueDefinitionsBeleg({
        eintraege: [EINTRAG],
        vorgang: 1,
        zeitpunkt: ZEIT,
        ungueltig,
        typen: { alt: 'date', neu: 'number' },
      });
      expect(text).toContain(`invalid="${ungueltig}" fromType="date" toType="number"`);
      const gedeutet = deuteDefinitionsBeleg(leseBelege(text).belege[0]);
      expect(gedeutet).toMatchObject({ ungueltig, typAlt: 'date', typNeu: 'number' });
    }
    expect(() =>
      baueDefinitionsBeleg({
        eintraege: [EINTRAG],
        vorgang: 1,
        zeitpunkt: ZEIT,
        typen: { alt: 'date', neu: 'x" y="1' },
      }),
    ).toThrow();
  });

  // 4T-002537 (Epic 3E-000267, F8 B): Eine Löschung nennt die Zahl der entfernten
  // Werte, auch wenn sie null ist; die Werte selbst stehen als Tripel.
  it('hält beim Löschen die Zahl der entfernten Werte fest, auch bei null', () => {
    for (const entfernt of [0, 1]) {
      const { text } = baueDefinitionsBeleg({
        eintraege: [EINTRAG],
        vorgang: 1,
        zeitpunkt: ZEIT,
        entfernt,
        entfernteWerte: entfernt ? [{ kennung: 'r-00001', feld: 'pages', wert: '204' }] : undefined,
      });
      expect(text).toContain(`removed="${entfernt}"`);
      const gedeutet = deuteDefinitionsBeleg(leseBelege(text).belege[0]);
      expect(gedeutet.entfernt).toBe(entfernt);
      expect(gedeutet.werte).toHaveLength(entfernt);
    }
    expect(() =>
      baueDefinitionsBeleg({ eintraege: [EINTRAG], vorgang: 1, zeitpunkt: ZEIT, entfernt: -1 }),
    ).toThrow();
  });

  // Nacharbeit vom 2026-11-05 (4T-002534): Art des Schema-Auftrags und das
  // betroffene Feld stehen ausdrücklich am Marker, beim Umbenennen dazu der neue
  // Name; ein Name mit Anführungszeichen oder Prozent-Zeichen übersteht den Weg.
  it('hält Art und Feld eines Schema-Auftrags fest und deutet einen Beleg ohne sie wie bisher', () => {
    const fall = (aenderung) =>
      deuteDefinitionsBeleg(
        leseBelege(
          baueDefinitionsBeleg({ eintraege: [EINTRAG], vorgang: 1, zeitpunkt: ZEIT, aenderung })
            .text,
        ).belege[0],
      ).aenderung;
    expect(fall({ art: 'addField', feld: 'isbn13' })).toEqual({
      art: 'addField',
      feld: 'isbn13',
      neuerName: null,
    });
    expect(fall({ art: 'renameField', feld: 'pages', neuerName: 'Pages' })).toEqual({
      art: 'renameField',
      feld: 'pages',
      neuerName: 'Pages',
    });
    expect(fall({ art: 'moveField', feld: 'a "b" 100%' }).feld).toBe('a "b" 100%');
    expect(fall(undefined)).toBeNull();
    const { text } = baueDefinitionsBeleg({
      eintraege: [EINTRAG],
      vorgang: 1,
      zeitpunkt: ZEIT,
      aenderung: { art: 'moveField', feld: 'onLoan' },
    });
    expect(text).toContain('action="moveField" field="onLoan"');
    expect(leseBelege(text).befunde).toEqual([]);
    for (const falsch of [
      { art: 'irgendwas', feld: 'x' },
      { art: 'addField', feld: '' },
      { art: 'renameField', feld: 'x' },
    ])
      expect(() =>
        baueDefinitionsBeleg({
          eintraege: [EINTRAG],
          vorgang: 1,
          zeitpunkt: ZEIT,
          aenderung: falsch,
        }),
      ).toThrow();
  });

  // 4T-002538 (Epic 3E-000267, F9 A): Eine gesetzte Pflicht-Angabe nennt die Zahl
  // der dadurch regelwidrigen Datensätze, auch wenn sie null ist, dazu Art und Feld.
  it('hält bei der Pflicht-Angabe die Zahl der regelwidrigen Datensätze fest, auch bei null', () => {
    for (const regelwidrig of [0, 3]) {
      const { text } = baueDefinitionsBeleg({
        eintraege: [EINTRAG],
        vorgang: 1,
        zeitpunkt: ZEIT,
        regelwidrig,
        aenderung: { art: 'setRequired', feld: 'pages' },
      });
      expect(text).toContain(`nonCompliant="${regelwidrig}"`);
      expect(text).toContain('action="setRequired" field="pages"');
      const gedeutet = deuteDefinitionsBeleg(leseBelege(text).belege[0]);
      expect(gedeutet.regelwidrig).toBe(regelwidrig);
      expect(gedeutet.aenderung).toEqual({ art: 'setRequired', feld: 'pages', neuerName: null });
    }
    expect(() =>
      baueDefinitionsBeleg({ eintraege: [EINTRAG], vorgang: 1, zeitpunkt: ZEIT, regelwidrig: -1 }),
    ).toThrow();
  });

  it('weist einen Beleg ohne Eintrag und unbrauchbare Werte ab', () => {
    expect(() => baueDefinitionsBeleg({ eintraege: [], vorgang: 1, zeitpunkt: ZEIT })).toThrow();
    expect(() =>
      baueDefinitionsBeleg({ eintraege: [EINTRAG], vorgang: 1, zeitpunkt: ZEIT, datensaetze: -1 }),
    ).toThrow();
    expect(() =>
      baueDefinitionsBeleg({
        eintraege: [EINTRAG],
        vorgang: 1,
        zeitpunkt: ZEIT,
        entfernteWerte: [{ kennung: 'r 1', feld: 'pages', wert: 'x' }],
      }),
    ).toThrow();
  });
});

describe('Definitions-Beleg: Schreiben an der Tabellen-Datei (4T-002400, E10.16)', () => {
  it('schreibt in der Tabellen-Form genau einen Beleg mit Vorgangs-Kennung aus dem Zähler', async () => {
    const wurzel = bereich();
    const tabelle = path.join(wurzel, 'Library.md');
    fs.writeFileSync(tabelle, TABELLE, 'utf8');
    const sperrVerwaltung = verwaltung();
    const deps = { bereichsWurzel: wurzel, sperrVerwaltung, jetzt: () => ZEIT };
    const eintraege = [{ name: 'pages', alt: '2: {}', neu: '2: {"label":"P"}' }];
    const erstes = await schreibeDefinitionsBeleg(
      tabelle,
      { eintraege },
      { ...deps, herkunft: HERKUNFT },
    );
    const zweites = await schreibeDefinitionsBeleg(
      tabelle,
      { eintraege },
      { ...deps, herkunft: HERKUNFT },
    );
    expect(erstes).toMatchObject({ ok: true, vorgang: 1, pfad: belegPfadFuer(tabelle) });
    expect(zweites).toMatchObject({ ok: true, vorgang: 2 });
    const { belege, befunde } = leseBelege(fs.readFileSync(belegPfadFuer(tabelle), 'utf8'));
    expect(befunde).toEqual([]);
    expect(belege.map((b) => [b.art, b.vorgang, b.benutzer])).toEqual([
      ['definition', '1', 'anna'],
      ['definition', '2', 'anna'],
    ]);
    // Keine Sperre bleibt liegen.
    expect(sperrVerwaltung.gehalteneSperren()).toEqual([]);
  });

  it('schreibt in der Kartei-Form an die Beleg-Datei der Tabellen-Datei, nicht an eine Karteikarte', async () => {
    const wurzel = bereich();
    const ordner = path.join(wurzel, 'Authors');
    fs.mkdirSync(ordner);
    const tabelle = path.join(ordner, 'Authors.md');
    fs.writeFileSync(
      tabelle,
      '---\ndb-table:\n  storage: cards\n  fields:\n    - name: name\n---\n',
      'utf8',
    );
    const karte = path.join(ordner, 'Lem.md');
    fs.writeFileSync(karte, '---\ndb-record: r-00001\nname: Lem\n---\n', 'utf8');
    const ergebnis = await schreibeDefinitionsBeleg(
      tabelle,
      { eintraege: [{ name: 'name', alt: '1: {}', neu: '1: {"label":"Name"}' }] },
      {
        bereichsWurzel: wurzel,
        sperrVerwaltung: verwaltung(),
        jetzt: () => ZEIT,
        herkunft: HERKUNFT,
      },
    );
    expect(ergebnis.ok).toBe(true);
    expect(fs.existsSync(path.join(ordner, 'Authors.mddl'))).toBe(true);
    expect(fs.existsSync(belegPfadFuer(karte))).toBe(false);
  });

  it('zieht ohne brauchbare Angaben keine Vorgangs-Kennung und schreibt nichts', async () => {
    const wurzel = bereich();
    const tabelle = path.join(wurzel, 'Library.md');
    const ergebnis = await schreibeDefinitionsBeleg(
      tabelle,
      { eintraege: [] },
      { bereichsWurzel: wurzel, sperrVerwaltung: verwaltung(), jetzt: () => ZEIT },
    );
    expect(ergebnis).toMatchObject({ ok: false, code: BELEG_CODES.ungueltig });
    expect(fs.readdirSync(wurzel)).toEqual([]);
  });

  it('meldet eine belegte Sperre mit eigenem Code und verweigert ohne Sperr-Verwaltung', async () => {
    const wurzel = bereich();
    const tabelle = path.join(wurzel, 'Library.md');
    const angaben = { eintraege: [{ name: 'x', alt: null, neu: '1: {}' }] };
    const belegt = {
      mitSperren: async () => ({ ok: true, nichtGenommen: true, konflikt: null }),
      zaehlerSperreFuer: () => async () => ({ ok: true, nichtGenommen: true }),
    };
    expect(
      await schreibeDefinitionsBeleg(tabelle, angaben, {
        bereichsWurzel: wurzel,
        sperrVerwaltung: belegt,
        abstaende: [],
        jetzt: () => ZEIT,
      }),
    ).toMatchObject({ ok: false, code: BELEG_CODES.gesperrt });
    expect(
      await schreibeDefinitionsBeleg(tabelle, angaben, {
        bereichsWurzel: wurzel,
        jetzt: () => ZEIT,
      }),
    ).toMatchObject({ ok: false, code: BELEG_CODES.ohneSperre });
    expect(fs.readdirSync(wurzel)).toEqual([]);
  });
});

describe('Definitions-Beleg beim Speichern im Editor (4T-002400, F2 A)', () => {
  function aufbau({ aktiv = true, sperrVerwaltung = verwaltung() } = {}) {
    const wurzel = bereich();
    const tabelle = path.join(wurzel, 'Library.md');
    fs.writeFileSync(tabelle, TABELLE, 'utf8');
    const belege = erzeugeDefinitionsBelegBeimSpeichern({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel } }),
      sperrVerwaltung,
      erweiterungAktiv: () => aktiv,
      jetzt: () => ZEIT,
      herkunft: HERKUNFT,
      abstaende: [],
    });
    return { wurzel, tabelle, belege };
  }

  it('belegt eine geänderte Definition genau einmal, mit dem Anmeldenamen', async () => {
    const { tabelle, belege } = aufbau();
    const neu = ersetze(TABELLE, 'label: Pages', 'label: Number of pages');
    expect(await belege({ pfad: tabelle, alterText: TABELLE, neuerText: neu })).toMatchObject({
      lage: 'geschrieben',
      vorgang: 1,
    });
    const { belege: gelesen } = leseBelege(fs.readFileSync(belegPfadFuer(tabelle), 'utf8'));
    expect(gelesen).toHaveLength(1);
    expect(gelesen[0]).toMatchObject({ art: 'definition', benutzer: 'anna' });
    expect(gelesen[0].felder.map((f) => f.name)).toEqual(['pages']);
  });

  it('belegt nichts ohne Änderung der Definition und bei bloßer Umformatierung', async () => {
    const { tabelle, belege } = aufbau();
    const prosa = ersetze(TABELLE, '# Library', '# Library\n\nNeuer Satz.');
    expect(await belege({ pfad: tabelle, alterText: TABELLE, neuerText: prosa })).toEqual({
      lage: 'unveraendert',
    });
    const eingerueckt = TABELLE.replace('  key: title', '  key:    title');
    expect(await belege({ pfad: tabelle, alterText: TABELLE, neuerText: eingerueckt })).toEqual({
      lage: 'unveraendert',
    });
    expect(
      await belege({ pfad: tabelle, alterText: '# Notiz\n', neuerText: '# Notiz\n\nmehr' }),
    ).toEqual({ lage: 'keineDefinition' });
    expect(fs.existsSync(belegPfadFuer(tabelle))).toBe(false);
  });

  it('erkennt und belegt im Aus-Zustand der Erweiterung nichts', async () => {
    const { wurzel, tabelle, belege } = aufbau({ aktiv: false });
    const neu = ersetze(TABELLE, 'label: Pages', 'label: Seiten');
    expect(await belege({ pfad: tabelle, alterText: TABELLE, neuerText: neu })).toEqual({
      lage: 'ausgeschaltet',
    });
    expect(fs.readdirSync(wurzel)).toEqual(['Library.md']);
  });

  it('meldet einen Fehlschlag, ohne zu werfen', async () => {
    const kaputt = {
      mitSperren: async () => {
        throw new Error('Laufwerk weg');
      },
      zaehlerSperreFuer: () => async () => ({ ok: true }),
    };
    const { tabelle, belege } = aufbau({ sperrVerwaltung: kaputt });
    const neu = ersetze(TABELLE, 'label: Pages', 'label: Seiten');
    expect(await belege({ pfad: tabelle, alterText: TABELLE, neuerText: neu })).toMatchObject({
      lage: 'fehlgeschlagen',
      code: BELEG_CODES.fehler,
    });
  });

  // N4 (4T-002539): Gespeichert aus dem Text mit Schema-Schritt trägt der Beleg bei
  // genau einer erkannten Änderung ihre Art und ihr Feld wie der geführte Weg.
  async function gedeutet(neu, mehr = {}) {
    const { tabelle, belege } = aufbau();
    const lage = await belege({ pfad: tabelle, alterText: TABELLE, neuerText: neu, ...mehr });
    expect(lage).toMatchObject({ lage: 'geschrieben' });
    const { belege: gelesen } = leseBelege(fs.readFileSync(belegPfadFuer(tabelle), 'utf8'));
    return deuteDefinitionsBeleg(gelesen[0]);
  }
  const FELDER_ALT = '    - name: title\n      type: string\n      label: Title\n';
  const PAGES = '    - name: pages\n      type: number\n      label: Pages\n';

  it('N4: nennt beim Speichern mit Schritt Art und Feld je Art der Änderung', async () => {
    const faelle = [
      [ersetze(TABELLE, PAGES, `${PAGES}    - name: isbn\n`), { art: 'addField', feld: 'isbn' }],
      [ersetze(TABELLE, PAGES, ''), { art: 'deleteField', feld: 'pages' }],
      [
        ersetze(TABELLE, '- name: pages', '- name: Pages'),
        { art: 'renameField', feld: 'pages', neuerName: 'Pages' },
      ],
      [ersetze(TABELLE, PAGES, `${PAGES}      required: true\n`), { art: 'setRequired' }],
    ];
    for (const [neu, aenderung] of faelle) {
      const beleg = await gedeutet(neu, { schritte: [4] });
      expect(beleg.aenderung).toMatchObject(aenderung);
      expect(beleg.schritt).toBe(4);
    }
    const typ = await gedeutet(ersetze(TABELLE, 'type: number', 'type: string'), {
      schritte: [2],
    });
    expect(typ.aenderung).toMatchObject({ art: 'changeType', feld: 'pages' });
    expect([typ.typAlt, typ.typNeu]).toEqual(['number', 'string']);
  });

  it('N4: Umsortieren mit Schritt trägt die Art ohne Feld, die Felder sind die Einträge', async () => {
    const neu = ersetze(TABELLE, `${FELDER_ALT}${PAGES}`, `${PAGES}${FELDER_ALT}`);
    const beleg = await gedeutet(neu, { schritte: [1] });
    expect(beleg.aenderung).toEqual({ art: 'moveField', feld: null, neuerName: null });
    expect(beleg.eintraege.map((e) => e.name).sort()).toEqual(['pages', 'title']);
  });

  it('N4: Pflicht-Angabe mit der Zahl der Rückfrage, ohne Zahl ohne Umfang', async () => {
    const neu = ersetze(TABELLE, PAGES, `${PAGES}      required: true\n`);
    expect((await gedeutet(neu, { schritte: [1], regelwidrig: 3 })).regelwidrig).toBe(3);
    expect((await gedeutet(neu, { schritte: [1], regelwidrig: 0 })).regelwidrig).toBe(0);
    expect((await gedeutet(neu, { schritte: [1], regelwidrig: null })).regelwidrig).toBeNull();
  });

  it('N4: mehrere Änderungen und Speichern ohne Schritt bleiben bei der allgemeinen Deutung', async () => {
    const mehrere = ersetze(
      TABELLE,
      PAGES,
      `    - name: seiten\n      type: number\n      label: Pages\n    - name: isbn\n`,
    );
    const zwei = await gedeutet(mehrere, { schritte: [1, 2] });
    expect(zwei.aenderung).toBeNull();
    expect([zwei.schritt, zwei.schrittBis]).toEqual([1, 2]);
    // «Nur den Text speichern»: kein Schritt, die Daten sind nicht angepasst.
    const nurText = await gedeutet(ersetze(TABELLE, PAGES, `${PAGES}    - name: isbn\n`), {
      regelwidrig: 0,
    });
    expect(nurText.aenderung).toBeNull();
    expect(nurText.regelwidrig).toBeNull();
  });
});

// Der Kanal `database:definitionsBelege` am echten Handler über die echte
// Registrier-Funktion und am echten Dateisystem (Muster `db-verwendung-kanal.test.js`).
describe('database:definitionsBelege: tabellenweite Lesung für die Übersicht (4T-002400, F12 A)', () => {
  const isMarkdownPath = (p) => /\.md$/i.test(p);

  function kanal({ aktiv = true, sicht = null } = {}) {
    const kanaele = new Map();
    registerDatabaseSchemaIpc((name, fn) => kanaele.set(name, fn), {
      areaRootForEvent: (event) => (event && event.wurzel) || null,
      backlinks: {
        ensureIndexForDemand: () => {},
        datenbankSicht: () =>
          sicht ? { status: 'ready', meta: null, sicht } : { status: 'unavailable', sicht: null },
      },
      isMarkdownPath,
      datenbankAktiv: () => aktiv,
    });
    return kanaele.get('database:definitionsBelege');
  }

  async function bestand() {
    const wurzel = bereich();
    const tabelle = path.join(wurzel, 'Library.md');
    fs.writeFileSync(tabelle, TABELLE, 'utf8');
    const sperrVerwaltung = verwaltung();
    for (const feld of ['title', 'pages']) {
      await schreibeDefinitionsBeleg(
        tabelle,
        { eintraege: [{ name: feld, alt: '1: {}', neu: '1: {"label":"x"}' }], datensaetze: 3 },
        { bereichsWurzel: wurzel, sperrVerwaltung, jetzt: () => ZEIT, herkunft: HERKUNFT },
      );
    }
    const sicht = { dbKindsPerFile: new Map([[tabelle, ['table']]]) };
    return { wurzel, tabelle, sicht };
  }

  it('liefert die Belege der Tabelle, jüngster zuerst, ohne Stände und Werte', async () => {
    const { wurzel, sicht } = await bestand();
    const antwort = await kanal({ sicht })({ wurzel, sender: { id: 1 } }, { tabelle: 'Library' });
    expect(antwort.status).toBe('ready');
    expect(antwort.belege).toEqual([
      {
        zeitpunkt: ZEIT,
        benutzer: 'anna',
        eintraege: [{ name: 'pages', art: 'geaendert', angabe: false }],
        datensaetze: 3,
        schritt: null,
        // 4T-002539 (S7): ohne mehrere Schritte keine letzte Nummer.
        schrittBis: null,
        // 4T-002534 (F3 B): ohne übernommenen Vorgabewert keine Zahl.
        vorgaben: null,
        // 4T-002536 (F7 A): ohne Typ-Wechsel weder Typen noch Zahl ungültiger Werte.
        ungueltig: null,
        typAlt: null,
        typNeu: null,
        // 4T-002537 (F8 B): ohne Löschung keine Zahl entfernter Werte.
        entfernt: null,
        // 4T-002538 (F9 A): ohne Pflicht-Angabe keine Zahl regelwidriger Datensätze.
        regelwidrig: null,
        // Nacharbeit 4T-002534: ohne Schema-Auftrag keine Angabe der Änderung.
        aenderung: null,
        werte: 0,
      },
      {
        zeitpunkt: ZEIT,
        benutzer: 'anna',
        eintraege: [{ name: 'title', art: 'geaendert', angabe: false }],
        datensaetze: 3,
        schritt: null,
        // 4T-002539 (S7): ohne mehrere Schritte keine letzte Nummer.
        schrittBis: null,
        // 4T-002534 (F3 B): ohne übernommenen Vorgabewert keine Zahl.
        vorgaben: null,
        // 4T-002536 (F7 A): ohne Typ-Wechsel weder Typen noch Zahl ungültiger Werte.
        ungueltig: null,
        typAlt: null,
        typNeu: null,
        // 4T-002537 (F8 B): ohne Löschung keine Zahl entfernter Werte.
        entfernt: null,
        // 4T-002538 (F9 A): ohne Pflicht-Angabe keine Zahl regelwidriger Datensätze.
        regelwidrig: null,
        // Nacharbeit 4T-002534: ohne Schema-Auftrag keine Angabe der Änderung.
        aenderung: null,
        werte: 0,
      },
    ]);
  });

  it('verweigert im Aus-Zustand, ohne Bereich, ohne Sicht und bei unbekannter Tabelle', async () => {
    const { wurzel, sicht } = await bestand();
    const leer = { status: 'unavailable', belege: [] };
    const e = { wurzel, sender: { id: 1 } };
    expect(await kanal({ aktiv: false, sicht })(e, { tabelle: 'Library' })).toEqual(leer);
    expect(await kanal({ sicht })({ sender: { id: 1 } }, { tabelle: 'Library' })).toEqual(leer);
    expect(await kanal()(e, { tabelle: 'Library' })).toEqual(leer);
    expect(await kanal({ sicht })(e, { tabelle: 'Fremd' })).toEqual(leer);
    expect(await kanal({ sicht })(e, null)).toEqual(leer);
  });

  it('reicht die Brücke unverändert durch', async () => {
    const invoke = vi.fn(async (name) => ({ name }));
    const bruecke = datenbankBruecke({ invoke, on: vi.fn() });
    const params = { tabelle: 'Library' };
    expect(await bruecke.databaseDefinitionsBelege(params)).toEqual({
      name: 'database:definitionsBelege',
    });
    expect(invoke).toHaveBeenCalledWith('database:definitionsBelege', params);
  });
});

// Nacharbeit vom 2026-11-05 (4T-002534): Der echte Schema-Auftrag schreibt Art und
// Feld an den Beleg. Ein Hinzufügen in der Mitte nennt sonst jedes Feld, das
// seine Stelle wechselt, weil der Vergleich der Einträge die Stelle mitzählt.
describe('Definitions-Beleg: Art und Feld aus dem Schema-Auftrag (4T-002534, Nacharbeit)', () => {
  const { erzeugeSchemaAuftrag } = require('../../src/main/database/schema-auftrag.js');
  const { erzeugeAbsichtsProtokoll } = require('../../src/main/database/intent-log.js');
  const { erzeugeWiederanlauf } = require('../../src/main/database/intent-recovery.js');
  const { leseBelegDatei } = require('../../src/main/database/change-log.js');

  function auftrag(dateien) {
    const KONFIG = { leseKonfig: async () => undefined };
    const v = erzeugeSperrVerwaltung({ ...KONFIG });
    const klammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung: v, ...KONFIG });
    const marken = new Map([...dateien].map(([p, m]) => [p, [m]]));
    return erzeugeSchemaAuftrag({
      sperrVerwaltung: v,
      absichtsProtokoll: klammer,
      wiederanlauf: erzeugeWiederanlauf({
        sperrVerwaltung: v,
        ...KONFIG,
        erweiterungAktiv: () => true,
        laeuft: (x) => klammer.laeuft(x),
      }),
      erweiterungAktiv: () => true,
      rechteFuer: async () => ({ status: 'ready', rolle: null, rechte: {} }),
      ungespeichert: () => false,
      tabellenSicht: () => ({
        status: 'ready',
        sicht: { files: new Map([...dateien.keys()].map((p) => [p, {}])), dbKindsPerFile: marken },
      }),
      jetzt: () => ZEIT,
      herkunft: HERKUNFT,
      warteAbstaende: [],
    });
  }

  it('nennt beim Hinzufügen in der Mitte, Verschieben und Umbenennen allein das betroffene Feld', async () => {
    const wurzel = bereich();
    const tabelle = path.join(wurzel, 'Library.md');
    fs.writeFileSync(tabelle, TABELLE, 'utf8');
    const schema = auftrag(new Map([[tabelle, 'table']]));
    const schritte = [
      { art: 'addField', name: 'isbn', typ: 'string', stelle: 1 },
      { art: 'moveField', name: 'pages', richtung: 'up' },
      { art: 'renameField', name: 'isbn', neuerName: 'ISBN' },
    ];
    for (const schritt of schritte) {
      const ergebnis = await schema.fuehreAus(wurzel, { tabelle: 'Library.md', schritt });
      expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
    }
    const gelesen = await leseBelegDatei(tabelle);
    const gedeutet = gelesen.belege.map((b) => deuteDefinitionsBeleg(b));
    expect(gedeutet.map((g) => g.aenderung)).toEqual([
      { art: 'addField', feld: 'isbn', neuerName: null },
      { art: 'moveField', feld: 'pages', neuerName: null },
      { art: 'renameField', feld: 'isbn', neuerName: 'ISBN' },
    ]);
    // Ohne die Angabe nennte das Hinzufügen in der Mitte auch das verschobene Feld.
    expect(gedeutet[0].eintraege.map((e) => e.name)).toEqual(['pages', 'isbn']);
  });
});
