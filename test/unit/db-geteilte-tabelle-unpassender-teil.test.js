// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117): Eine
// geteilte Tabelle mit einer Datei, die nach ihrem Namen ein Folgeteil ist, deren
// Zuordnungs-Zeile aber fehlt oder eine andere Position nennt. Seit 4T-003216
// zählt eine solche Datei nicht zum Dokument; ohne Abweisung schriebe und gäbe
// die Datenbank aus, als gäbe es ihre Datensätze nicht. Kein Vorgang führt
// deshalb etwas aus, jede Datei bleibt byte-gleich, und die Meldung nennt die
// Datei. Lesen und Anzeigen bleiben möglich, und beide Auswege führen heraus:
// den Dateikopf berichtigen oder die zufällig so benannte Datei umbenennen.
//
// Echte Module am echten Dateisystem in temporären Ordnern; allein die Dialoge
// sind Attrappen.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { erzeugeAblageFormWechsel } from '../../src/main/database/storage-form-switch.js';
import { erzeugeSchemaAuftrag } from '../../src/main/database/schema-auftrag.js';
import { trageSchemaSchrittEin } from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugePaketAktualisierung } from '../../src/main/database/paket-aktualisieren.js';
import { leseTabellenBestand } from '../../src/main/database/record-auftrag-bestand.js';
import { liesDatensatz } from '../../src/main/database/datensatz-auskunft.js';
import { liesDatensatzListe } from '../../src/main/database/datensatz-liste.js';
import { liesListe } from '../../src/main/database/listen-auskunft.js';
import { erzeugeDefinitionsRueckfrage } from '../../src/main/database/definitions-rueckfrage.js';
import { pruefeKonsistenz } from '../../src/main/database/konsistenz-pruefung.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { loeschschutzRegel } from '../../src/main/database/record-regel-loeschschutz.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { alsAblageFormAntwort, alsSchemaAntwort } from '../../src/main/ipc/database-schema.js';
import { registerDatabaseCsvExportIpc } from '../../src/main/ipc/database-csv-export.js';
import { registerDatabaseCsvImportIpc } from '../../src/main/ipc/database-csv-import.js';
import { registerDatabasePaketExportIpc } from '../../src/main/ipc/database-paket-export.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';
import { loeseErgebnisAuf } from '../../src/shared/database/auftrag-text.js';
import { tForLocale } from '../../src/main/menu/menu-dict.js';
import { raeumeAuf, bereich, lege, sichtVon, STECKBRIEF } from './paket-bereich-helfer.js';

const fsp = fs.promises;
const KONFIG = { leseKonfig: async () => undefined };
const ALLE = async () => ({ status: 'ready', rolle: null, rechte: {} });
const HERKUNFT = () => ({ benutzer: 'anna', rechner: 'SC-026' });
const ZEITPUNKT = '2026-12-23T16:00:00Z';
const TEIL_2 = 'Buecher•part-00002.md';
const TEIL_3 = 'Buecher•part-00003.md';
const SPRACHEN = ['de', 'en', 'fr', 'es', 'it'];

let verwaltungen = [];
afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  raeumeAuf();
});

// --- Die Tabelle: sechs Datensätze in drei Dateien ----------------------------------------

const satz = (nr, titel, seiten) => [`|- id="r-0000${nr}"`, `| ${titel}`, `| ${seiten}`];
const zuordnung = (index) => ['---', `doc-part: v1|${index}|Buecher`, '---'];

function kopfText({ stand = 6, karten = false, mehr = [] } = {}) {
  return [
    '---',
    'doc-part: v1|1|Buecher',
    'db-table:',
    ...(karten ? ['  storage: cards'] : []),
    '  key: titel',
    '  fields:',
    '    - name: titel',
    '    - name: seiten',
    '      type: number',
    ...(stand === null ? [] : [`  lastId: ${stand}`]),
    ...mehr,
    '---',
    '',
    '```perspective-records',
    ...satz(1, 'Dune', 412),
    ...satz(2, 'Ubik', 202),
    '',
  ].join('\n');
}

const teil2 = (kopf) => [...kopf, ...satz(3, 'Solaris', 224), ...satz(4, 'Eden', 270), ''];
const teil3 = (kopf) => [...kopf, ...satz(5, 'Fiasko', 380), ...satz(6, 'Lem', 99), '```', ''];

/**
 * Ein Bereich mit der Tabelle «Buecher».
 *
 * @param {{zwei?: string[], drei?: string[], kopf?: object}} [p] Die Kopf-Zeilen
 *   der Teile; die Vorgabe ist Teil 2 mit der falschen Position 9.
 */
function buecher({ zwei = zuordnung(9), drei = zuordnung(3), kopf = {} } = {}) {
  const wurzel = bereich();
  lege(wurzel, 'Buecher.md', kopfText(kopf));
  lege(wurzel, TEIL_2, teil2(zwei).join('\n'));
  lege(wurzel, TEIL_3, teil3(drei).join('\n'));
  return wurzel;
}

// Der letzte Teil ohne Zuordnungs-Zeile, dazu kein gespeicherter Hochwasserstand.
const ohneLetzten = () => buecher({ zwei: zuordnung(2), drei: [], kopf: { stand: null } });

const verweisTabelle = (feld, tabelle, kennung) =>
  [
    '---',
    'db-table:',
    '  fields:',
    `    - name: ${feld}`,
    '      type: record',
    '      options:',
    `        table: ${tabelle}`,
    '  lastId: 1',
    '---',
    '',
    '```perspective-records',
    '|- id="r-00001"',
    `| ${kennung}`,
    '```',
    '',
  ].join('\n');

// Jede Datei des Bereichs mit ihrem Inhalt, ohne den Ordner der Sperren.
function stand(wurzel) {
  return fs
    .readdirSync(wurzel, { recursive: true })
    .map(String)
    .filter((n) => !n.startsWith(DEFAULT_LOCK_FOLDER_NAME))
    .filter((n) => fs.statSync(path.join(wurzel, n)).isFile())
    .sort()
    .map((n) => [n, fs.readFileSync(path.join(wurzel, n)).toString('base64')]);
}

// --- Die Strecke ---------------------------------------------------------------------------

async function strecke(wurzel) {
  const zustand = { sicht: await sichtVon(wurzel) };
  const tabellenSicht = () => ({ status: 'ready', sicht: zustand.sicht, meta: { wurzel } });
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (v) => absichtsProtokoll.laeuft(v),
  });
  const gemeinsam = {
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf,
    erweiterungAktiv: () => true,
    rechteFuer: ALLE,
    jetzt: () => ZEITPUNKT,
    herkunft: HERKUNFT,
    warteAbstaende: [],
  };
  const schema = erzeugeSchemaAuftrag({
    ...gemeinsam,
    ungespeichert: () => false,
    tabellenSicht,
    trageSchrittEin: trageSchemaSchrittEin,
  });
  const schreib = erzeugeSchreibSchnittstelle({
    ...gemeinsam,
    pruefNaht: erzeugePruefNaht({
      regeln: [verweisRegel, schluesselRegel, loeschschutzRegel],
      tabellenSicht,
      rechteFuer: ALLE,
      fsp,
    }),
  });
  // Die ausgegebene Datei liegt außerhalb des Bereichs.
  const ziel = path.join(bereich(), 'Ausgabe');
  const kanaele = new Map();
  const deps = {
    app: { getSystemLocale: () => 'de-DE', getName: () => 'EM4me' },
    dialog: {
      showSaveDialog: async () => ({ canceled: false, filePath: ziel }),
      showOpenDialog: async () => ({ canceled: false, filePaths: [ziel] }),
      showMessageBox: async () => ({ response: 0 }),
    },
    senderWindow: () => null,
    areaRootForEvent: () => wurzel,
    backlinks: {
      ensureIndexForDemand: () => {},
      datenbankSicht: tabellenSicht,
      bufferTextFor: () => null,
      hatUngespeichertenStand: () => false,
      overlaysUnder: () => null,
      ungespeichertePfadeUnter: () => [],
    },
    isMarkdownPath: (p) => /\.md$/i.test(p),
    datenbankAktiv: () => true,
    fullVersion: () => '1.0.0',
    tForWindow: (_fenster, key) => key,
    leseListentrennzeichen: () => ';',
    leseDezimalzeichen: () => '.',
    schreibSchnittstelle: schreib,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
  };
  const registriere = (kanal, fn) => kanaele.set(kanal, fn);
  registerDatabaseCsvExportIpc(registriere, deps);
  registerDatabaseCsvImportIpc(registriere, deps);
  registerDatabasePaketExportIpc(registriere, deps);
  return {
    ziel,
    schema,
    wechsel: erzeugeAblageFormWechsel({ schemaAuftrag: schema, tabellenSicht }),
    aktualisierung: erzeugePaketAktualisierung({ schemaAuftrag: schema }),
    schreib,
    neuGelesen: async () => {
      zustand.sicht = await sichtVon(wurzel);
    },
    ruf: (kanal, params) => kanaele.get(kanal)({ sender: { id: 7 } }, params),
    auftrag: (anweisung) =>
      schreib.fuehreAuftragAus(wurzel, {
        anweisungen: [{ tabelle: 'Buecher.md', ...anweisung }],
      }),
    schritt: (schritt) => schema.fuehreAus(wurzel, { tabelle: 'Buecher.md', schritt }),
  };
}

const csv = (s) =>
  s.ruf('database:exportCsv', { tabelle: 'Buecher', trennzeichen: ';', schutz: false });

const HINZU = { art: 'addField', name: 'isbn', typ: 'string', stelle: 1 };
const UMBENENNEN = { art: 'renameField', name: 'seiten', neuerName: 'umfang' };

// Die Lage der Schreib-Schnittstelle zu der Datei, die nicht passt.
const lage = (datei) => ({ ok: false, lagen: [{ code: 'auftragTeilPasstNicht', datei }] });
const SCHEMA_LAGE = { ok: false, code: 'schemaTeilPasstNicht', datei: TEIL_2 };

async function unveraendert(wurzel, vorgang, erwartet) {
  const vorher = stand(wurzel);
  const ergebnis = await vorgang();
  expect(ergebnis).toMatchObject(erwartet);
  expect(stand(wurzel)).toEqual(vorher);
  return ergebnis;
}

// --- Fälle ---------------------------------------------------------------------------------

describe('Ausgeben mit unpassendem Teil (Antwort 117)', () => {
  it('CSV-Ausgabe: abgewiesen mit der Datei, nichts geschrieben', async () => {
    const wurzel = buecher();
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => csv(s), {
      ok: false,
      code: 'csvTeilPasstNicht',
      datei: TEIL_2,
    });
    expect(fs.existsSync(s.ziel)).toBe(false);
  });

  it('Paket mit Daten: schon die Wahl nennt die Datei, das Ausgeben schreibt nichts', async () => {
    const wurzel = buecher();
    lege(wurzel, 'Bibliothek.md', STECKBRIEF);
    const s = await strecke(wurzel);
    const erwartet = { ok: false, code: 'teilPasstNicht', datei: TEIL_2 };
    await unveraendert(wurzel, () => s.ruf('database:paketWahl'), erwartet);
    const wahl = { tabellenMitDaten: ['Buecher.md'], weitere: [], aenderungsbelege: 'none' };
    const params = { ...wahl, bestaetigt: true, signatur: 'x' };
    await unveraendert(wurzel, () => s.ruf('database:exportPaket', params), erwartet);
    expect(fs.existsSync(s.ziel)).toBe(false);
  });
});

describe('Schreiben mit unpassendem Teil (Antwort 117)', () => {
  it('CSV-Einlesen: abgewiesen mit der Datei', async () => {
    const wurzel = buecher();
    const s = await strecke(wurzel);
    fs.writeFileSync(s.ziel, 'titel;seiten\nNeu;1\n', 'utf8');
    await unveraendert(wurzel, () => s.ruf('database:csvImportOpen', { tabelle: 'Buecher' }), {
      ok: false,
      code: 'csvTeilPasstNicht',
      datei: TEIL_2,
    });
  });

  it('CSV-Einlesen: passt der Teil erst beim Anwenden nicht mehr, nennt die Antwort die Datei', async () => {
    const wurzel = buecher({ zwei: zuordnung(2) });
    const s = await strecke(wurzel);
    fs.writeFileSync(s.ziel, 'titel;seiten\nNeu;1\n', 'utf8');
    const offen = await s.ruf('database:csvImportOpen', { tabelle: 'Buecher' });
    expect(offen.ok).toBe(true);
    const params = { vorgang: offen.vorgang, trennzeichen: ';', angaben: {} };
    const { plan } = await s.ruf('database:csvImportPlan', params);
    lege(wurzel, TEIL_2, teil2(zuordnung(9)).join('\n'));
    await unveraendert(
      wurzel,
      () => s.ruf('database:csvImportApply', { ...params, signatur: plan.signatur }),
      { ok: false, code: 'csvTeilPasstNicht', datei: TEIL_2 },
    );
  });

  it('Anlegen mit einem Schlüssel, der im ausgelassenen Teil vergeben ist', async () => {
    const wurzel = buecher();
    const s = await strecke(wurzel);
    const neu = { art: 'create', werte: { titel: 'Solaris', seiten: '1' } };
    await unveraendert(wurzel, () => s.auftrag(neu), lage(TEIL_2));
  });

  it('letzter Teil ohne Zuordnungs-Zeile, kein Hochwasserstand: keine Kennung doppelt', async () => {
    const wurzel = ohneLetzten();
    const s = await strecke(wurzel);
    const neu = { art: 'create', werte: { titel: 'Neu', seiten: '1' } };
    await unveraendert(wurzel, () => s.auftrag(neu), lage(TEIL_3));
    await unveraendert(
      wurzel,
      () => s.schreib.eroeffneNeuanlage(wurzel, 'Buecher.md'),
      lage(TEIL_3),
    );
  });

  it.each([
    ['ändern', { art: 'update', werte: { seiten: '225' } }],
    ['löschen', { art: 'delete' }],
  ])('Datensatz aus dem ausgelassenen Teil %s: der wahre Grund', async (_titel, anweisung) => {
    const wurzel = buecher();
    const s = await strecke(wurzel);
    const erwartet = { titel: 'Solaris', seiten: '224' };
    const ergebnis = await unveraendert(
      wurzel,
      () => s.auftrag({ ...anweisung, id: 'r-00003', erwartet }),
      lage(TEIL_2),
    );
    expect(ergebnis.lagen).toHaveLength(1);
  });

  it('Prüf-Lauf der Maske ohne Schreiben: dieselbe Auskunft', async () => {
    const wurzel = buecher();
    const s = await strecke(wurzel);
    const anweisung = { tabelle: 'Buecher.md', art: 'create', werte: { titel: 'Neu' } };
    await unveraendert(
      wurzel,
      () => s.schreib.pruefeAuftrag(wurzel, { anweisungen: [anweisung] }),
      lage(TEIL_2),
    );
  });
});

describe('Regeln über eine andere Tabelle mit unpassendem Teil (Antwort 117)', () => {
  const regelLage = {
    ok: false,
    lagen: [{ code: 'auftragPruefBefund', naht: { code: 'regelTeilPasstNicht', datei: TEIL_2 } }],
  };

  it('Verweis auf einen Datensatz der großen Tabelle', async () => {
    const wurzel = buecher();
    lege(wurzel, 'Ausleihen.md', verweisTabelle('buch', 'Buecher', 'r-00001'));
    const s = await strecke(wurzel);
    const neu = { tabelle: 'Ausleihen.md', art: 'create', werte: { buch: 'r-00003' } };
    await unveraendert(wurzel, () => s.auftrag(neu), regelLage);
  });

  it('Löschen eines Datensatzes, auf den die große Tabelle verweisen kann', async () => {
    const wurzel = bereich();
    lege(wurzel, 'Regale.md', verweisTabelle('regal', 'Regale', '').replace('| \n', '| A\n'));
    const text = kopfText().replace(
      'type: number',
      'type: record\n      options:\n        table: Regale',
    );
    lege(wurzel, 'Buecher.md', text);
    lege(wurzel, TEIL_2, teil2(zuordnung(9)).join('\n').replace('224', 'r-00001'));
    lege(wurzel, TEIL_3, teil3(zuordnung(3)).join('\n'));
    const s = await strecke(wurzel);
    const weg = { tabelle: 'Regale.md', art: 'delete', id: 'r-00001', erwartet: { regal: 'A' } };
    await unveraendert(wurzel, () => s.auftrag(weg), regelLage);
  });
});

describe('Definition und Ablage-Form mit unpassendem Teil (Antwort 117)', () => {
  it.each([
    ['Feld an zweiter Stelle hinzufügen', HINZU],
    ['Feld umbenennen samt Nachzug der Verweise', UMBENENNEN],
    ['Feld löschen', { art: 'deleteField', name: 'seiten' }],
  ])('%s: Vorschau und Ausführung abgewiesen', async (_titel, schritt) => {
    const wurzel = buecher();
    lege(wurzel, 'Liste.md', '```perspective-query\nfrom Buecher\nselect titel, seiten\n```\n');
    const s = await strecke(wurzel);
    const anfrage = { tabelle: 'Buecher.md', schritt };
    await unveraendert(wurzel, () => s.schema.vorschau(wurzel, anfrage), SCHEMA_LAGE);
    await unveraendert(wurzel, () => s.schritt(schritt), SCHEMA_LAGE);
  });

  it.each([
    ['Tabellen-Form', false],
    ['Kartei-Form', true],
  ])('Wechsel der Ablage-Form aus der %s: abgewiesen', async (_titel, karten) => {
    const wurzel = buecher({ kopf: { karten } });
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.wechsel.vorschau(wurzel, 'Buecher.md'), SCHEMA_LAGE);
    await unveraendert(
      wurzel,
      () => s.wechsel.fuehreAus(wurzel, { tabelle: 'Buecher.md', signatur: 'x' }),
      SCHEMA_LAGE,
    );
  });

  it('Beide Kanäle reichen den Datei-Namen für die Meldung an das Fenster weiter', () => {
    expect(alsSchemaAntwort(SCHEMA_LAGE, '')).toMatchObject(SCHEMA_LAGE);
    expect(alsAblageFormAntwort(SCHEMA_LAGE, '')).toMatchObject(SCHEMA_LAGE);
  });
});

// Ein eingelesenes Paket «P-1» mit der Tabelle «Buecher»; die Lieferung der
// zweiten Fassung bringt das Feld `isbn`.
describe('Aktualisierung eines Pakets mit unpassendem Teil (Antwort 117)', () => {
  const FELDER = [
    { name: 'titel', type: 'string' },
    { name: 'seiten', type: 'number' },
  ];
  const ISBN = { name: 'isbn', type: 'string' };
  const SCHRITTE = [
    { n: 1, op: 'addField', field: FELDER[0], after: null },
    { n: 2, op: 'addField', field: FELDER[1], after: 'titel' },
  ];
  const angaben = (revision) => ({
    id: 'P-1',
    revision,
    name: 'Bibliothek',
    version: `${revision}.0`,
    created: '2026-11-01T10:00:00Z',
    program: { name: 'EM4me', version: '1.161.1' },
    files: [{ path: 'Buecher.md', sha256: 'a'.repeat(64) }],
  });
  const definition = (fields, schemaSteps) => ({ key: 'titel', fields, schemaSteps });

  function eingelesen(teile) {
    const mehr = ['  schemaSteps:'];
    for (const s of SCHRITTE)
      mehr.push(
        `    - n: ${s.n}`,
        '      op: addField',
        '      field:',
        `        name: ${s.field.name}`,
        `        type: ${s.field.type}`,
        `      after: ${s.after}`,
        '      package: P-1',
        `      packageStep: ${s.n}`,
      );
    const wurzel = buecher({ ...teile, kopf: { mehr } });
    const { files, ...paket } = angaben(1);
    const merk = {
      schemaVersion: 2,
      package: paket,
      importedAt: '2026-11-02T10:00:00Z',
      transaction: '1',
      files,
      tables: {
        Buecher: {
          storage: 'table',
          definition: definition(FELDER, SCHRITTE),
          localStep: 2,
          fields: FELDER.map((f, k) => ({
            row: k + 1,
            package: f.name,
            local: f.name,
            state: 'linked',
            touched: [],
          })),
          orderTouched: false,
          declined: [],
        },
      },
    };
    lege(wurzel, 'Area_Package.mdda', `${JSON.stringify(merk, null, 2)}\n`);
    return wurzel;
  }

  const LIEFERUNG = {
    beschreibung: angaben(2),
    tabellen: {
      Buecher: {
        storage: 'table',
        behaelter: definition(
          [...FELDER, ISBN],
          [...SCHRITTE, { n: 3, op: 'addField', field: ISBN, after: 'seiten' }],
        ),
      },
    },
  };

  it('Vorschau und Anwenden abgewiesen, auch wenn der Teil erst danach unpassend wird', async () => {
    const wurzel = eingelesen();
    const s = await strecke(wurzel);
    const vorschau = () => s.aktualisierung.vorschau(wurzel, { lieferung: LIEFERUNG });
    await unveraendert(wurzel, vorschau, SCHEMA_LAGE);

    lege(wurzel, TEIL_2, teil2(zuordnung(2)).join('\n'));
    const v = await vorschau();
    expect(v.ok, JSON.stringify(v)).toBe(true);
    lege(wurzel, TEIL_2, teil2(zuordnung(9)).join('\n'));
    const wende = () =>
      s.aktualisierung.wende(wurzel, { lieferung: LIEFERUNG, signatur: v.signatur });
    await unveraendert(wurzel, wende, SCHEMA_LAGE);
  });
});

describe('Lesen und Anzeigen bleiben möglich (Antwort 117)', () => {
  it('Maske, Liste und Konsistenz-Prüfung zeigen alle sechs Datensätze', async () => {
    const wurzel = buecher();
    lege(wurzel, 'Ausleihen.md', verweisTabelle('buch', 'Buecher', 'r-00003'));
    const sicht = await sichtVon(wurzel);
    const liste = await liesDatensatzListe({ fsp, wurzel, sicht, tabelle: 'Buecher' });
    expect(liste.status).toBe('ready');
    expect(liste.datensaetze).toHaveLength(6);
    const einer = await liesDatensatz({
      fsp,
      wurzel,
      sicht,
      tabelle: 'Buecher.md',
      kennung: 'r-00003',
      cache: new Map(),
    });
    expect(einer).toMatchObject({ status: 'ready', erwartet: { titel: 'Solaris', seiten: '224' } });
    // Der Verweis auf einen Datensatz des Teils ist kein toter Verweis.
    const tabelle = path.join(wurzel, 'Ausleihen.md');
    const { befunde } = await pruefeKonsistenz({ fsp, wurzel, sicht, tabelle });
    expect(befunde).toEqual([]);
  });

  it('Listen-Maske: eine Zeile aus dem Teil gilt nicht als gesperrt', async () => {
    const wurzel = buecher({ kopf: { mehr: ['  editable: seiten > 0'] } });
    const query = 'TABLE titel FROM records("Buecher")';
    lege(
      wurzel,
      'Liste.md',
      [
        '---',
        'db-query:',
        '  editable: true',
        '---',
        '```perspective-query',
        query,
        '```',
        '',
      ].join('\n'),
    );
    const liste = await liesListe({
      fsp,
      wurzel,
      sicht: await sichtVon(wurzel),
      pfad: path.join(wurzel, 'Liste.md'),
      query,
      spalten: ['titel'],
      tabelle: path.join(wurzel, 'Buecher.md'),
      kennungen: ['r-00001', 'r-00003'],
    });
    expect(liste).toMatchObject({ istListe: true, nichtAenderbar: [] });
  });

  it('Rückfrage beim Speichern der Definition zählt die Datensätze des Teils mit', async () => {
    const wurzel = buecher();
    const pfad = path.join(wurzel, 'Buecher.md');
    const fragen = [];
    const frage = erzeugeDefinitionsRueckfrage({
      tabellenSicht: () => ({ status: 'unavailable', sicht: null, meta: { wurzel } }),
      erweiterungAktiv: () => true,
      frage: async (_fenster, optionen) => {
        fragen.push(`${optionen.message}\n${optionen.detail}`);
        return { response: 1 };
      },
      t: (_fenster, key) => tForLocale('de', key),
      fsp,
    });
    const alterText = kopfText();
    const neuerText = kopfText({ karten: true });
    const vorher = stand(wurzel);
    const antwort = await frage({ pfad, bereichsWurzel: wurzel, alterText, neuerText });
    expect(antwort.lage).toBe('abgebrochen');
    expect(fragen).toHaveLength(1);
    expect(fragen[0]).toMatch(/\b6 /);
    expect(stand(wurzel)).toEqual(vorher);
  });

  it('ohne den Lese-Modus liefert der Bestand die Lage mit Datei und Grund', async () => {
    const pfad = (wurzel) => path.join(wurzel, 'Buecher.md');
    const falsch = await leseTabellenBestand(fsp, pfad(buecher()), 'Buecher.md');
    expect(falsch).toMatchObject({
      ok: false,
      lage: {
        code: 'auftragTeilPasstNicht',
        tabelle: 'Buecher.md',
        datei: TEIL_2,
        grund: 'anderePosition',
      },
    });
    const ohne = await leseTabellenBestand(fsp, pfad(ohneLetzten()), 'Buecher.md');
    expect(ohne.lage).toMatchObject({ datei: TEIL_3, grund: 'ohneZuordnung' });
  });
});

describe('Beide Auswege führen heraus (Antwort 117)', () => {
  it('Dateikopf berichtigen: Ausgabe und Schreiben gelingen, alle Datensätze sind da', async () => {
    const wurzel = buecher();
    const s = await strecke(wurzel);
    expect((await csv(s)).ok).toBe(false);
    lege(wurzel, TEIL_2, teil2(zuordnung(2)).join('\n'));
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: 6 });
    const titel = ['Dune', 'Ubik', 'Solaris', 'Eden', 'Fiasko', 'Lem'];
    const ausgabe = fs.readFileSync(s.ziel, 'utf8');
    expect(titel.filter((t) => ausgabe.includes(t))).toEqual(titel);
    const erwartet = { titel: 'Solaris', seiten: '224' };
    const aenderung = { art: 'update', id: 'r-00003', werte: { seiten: '225' }, erwartet };
    expect(await s.auftrag(aenderung)).toMatchObject({ ok: true });
    expect(await s.schritt(HINZU)).toMatchObject({ ok: true, datensaetze: 6 });
  });

  it('zufällig so benannte eigenständige Tabelle umbenennen: beide arbeiten wieder', async () => {
    const wurzel = bereich();
    lege(wurzel, 'Buecher.md', kopfText({ stand: 4 }));
    lege(wurzel, TEIL_2, [...teil2(zuordnung(2)).slice(0, -1), '```', ''].join('\n'));
    const eigene = kopfText({ stand: 2 }).replace('doc-part: v1|1|Buecher\n', '');
    const fremd = lege(wurzel, TEIL_3, `${eigene}\`\`\`\n`);
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => csv(s), { code: 'csvTeilPasstNicht', datei: TEIL_3 });

    fs.renameSync(fremd, path.join(wurzel, 'Sonderdrucke.md'));
    await s.neuGelesen();
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: 4 });
    const neu = { art: 'create', werte: { titel: 'Neu', seiten: '1' } };
    expect(await s.auftrag(neu)).toMatchObject({ ok: true, ergebnisse: [{ id: 'r-00005' }] });
    const dort = await s.auftrag({ ...neu, tabelle: 'Sonderdrucke.md' });
    expect(dort).toMatchObject({ ok: true, ergebnisse: [{ id: 'r-00003' }] });
  });

  // Nicht geändert: Bei ungeteilter Kopf-Datei hat schon 1.166.1 den Ordner
  // nicht gelesen; die Nachbar-Datei gehört nicht dazu und hält nichts an.
  it('eine ungeteilte Tabelle neben einer so benannten Datei arbeitet weiter', async () => {
    const wurzel = bereich();
    const text = kopfText({ stand: 2 }).replace('doc-part: v1|1|Buecher\n', '');
    lege(wurzel, 'Buecher.md', `${text}\`\`\`\n`);
    lege(wurzel, TEIL_2, 'Notiz\n');
    const s = await strecke(wurzel);
    expect(await csv(s)).toMatchObject({ ok: true, datensaetze: 2 });
  });
});

describe('Der Satz der Abweisung (Antwort 117)', () => {
  const DEUTSCH =
    `Nicht ausgeführt: Die Datei «${TEIL_2}» gehört nach ihrem Namen zu dieser Tabelle, ` +
    'nach ihrem Dateikopf aber nicht. Bitte Name und Dateikopf dieser Datei in ' +
    'Übereinstimmung bringen. Es wurde nichts geändert.';

  it.each(SPRACHEN)('Maske, «%s»: nennt die Datei ohne Platzhalter', async (sprache) => {
    const wurzel = buecher();
    const s = await strecke(wurzel);
    const ergebnis = await s.auftrag({ art: 'create', werte: { titel: 'Neu' } });
    const t = (key) => tForLocale(sprache, key);
    const [{ text }] = loeseErgebnisAuf(ergebnis, { t, sprache });
    expect(text).toContain(`«${TEIL_2}»`);
    expect(text).not.toMatch(/[{}]/);
    if (sprache === 'de') expect(text).toBe(DEUTSCH);
  });

  it.each([
    'database.auftrag.regelTeilPasstNicht',
    'database.fields.error.schemaTeilPasstNicht',
    'database.csvExport.error.csvTeilPasstNicht',
    'database.csvImport.error.csvTeilPasstNicht',
    'database.paketExport.error.teilPasstNicht',
    'database.paketImport.error.schemaTeilPasstNicht',
  ])('%s steht in jeder Sprache und nennt die Datei', (key) => {
    for (const sprache of SPRACHEN) {
      expect(tForLocale(sprache, key)).not.toBe(key);
      expect(tForLocale(sprache, key)).toContain('{datei}');
    }
  });
});
