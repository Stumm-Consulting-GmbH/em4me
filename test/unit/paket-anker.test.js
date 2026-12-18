// 4T-002772 (Epic 3E-000269, E6): Der Anker-Beleg eines aus einem Paket
// eingelesenen Datensatzes.
//
// Teil 1, die Beleg-Art selbst: Bauen, Schreiben und Lesen, die Verkettung,
// die am Anker neu ansetzt, die Verdichtung, die nie über ihn hinweggeht, und
// die beiden Übertragungs-Wege samt Wiederhol-Erkennung, die ihn ohne eigene
// Änderung tragen müssen, weil er die Kennung seines Datensatzes trägt.
//
// Teil 2, das Einlesen: Anker je geliefertem Datensatz, Identität des
// Empfängers, Merk-Datei. Gearbeitet wird an echten Temp-Verzeichnissen, weil
// der Gegenstand der Datei-Zugriff ist.
import { describe, it, expect, afterEach } from 'vitest';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  ART_ANCHOR,
  BELEG_CODES,
  anfuegeText,
  baueBeleg,
  belegeZuDatensatz,
  leseBelege,
  pruefeVerkettung,
  serialisiereBeleg,
} from '../../src/shared/database/change-record.js';
import { verdichte } from '../../src/shared/database/change-compaction.js';
import {
  baueBelegUebertragung,
  belegPfadFuer,
  zaehleBelegeDerTabelle,
} from '../../src/main/database/change-log.js';
import { EINLESE_CODES as C } from '../../src/main/database/paket-einlesen-plan.js';
import {
  MERK_DATEI_NAME,
  MERK_SCHEMA_VERSION,
  ZEILEN_ZUSTAENDE,
} from '../../src/main/database/paket-einlesen-herkunft.js';
import {
  leseMerkDatei,
  leseMerkStand,
  zuordnungAus,
  MERK_ZUSTAENDE,
  ZUORDNUNG_GRUENDE,
} from '../../src/main/database/paket-merkdatei.js';
import { LIBRARY_KOPF } from './paket-bereich-helfer.js';
import { paketArtVon } from '../../src/shared/database/paket-positivliste.js';
import { registerDatabaseIpc } from '../../src/main/ipc/database.js';
import {
  raeumeEinlesenAuf,
  ZEITPUNKT,
  HERKUNFT as EMPFAENGER,
  KENNUNG,
  ANGABEN,
  aufbau,
  paket,
  liesEin,
  text,
  da,
  lege,
} from './paket-einlesen-aufbau.js';

const AT = '2026-11-22T09:00:00Z';
const HERKUNFT = { benutzer: 'empfaenger', rechner: 'pc-empfaenger' };

function anker(id = 'r-00001', mehr = {}) {
  return baueBeleg({
    art: ART_ANCHOR,
    id,
    zeitpunkt: AT,
    vorgang: 50,
    felder: [],
    anker: { paket: 'pk-7f3a', stand: 7 },
    herkunft: HERKUNFT,
    ...mehr,
  });
}

function aenderung(
  id,
  art,
  alt,
  neu,
  vorgang,
  herkunft = { benutzer: 'ersteller', rechner: 'pc' },
) {
  return baueBeleg({
    art,
    id,
    zeitpunkt: AT,
    vorgang,
    felder: [{ name: 'Ort', alt, neu }],
    herkunft,
  });
}

// Mitgebrachte Geschichte eines Datensatzes, Anker, Anlege-Beleg des Empfängers.
function eingelesen(id = 'r-00001') {
  return [
    aenderung(id, 'create', null, 'Basel', 3),
    aenderung(id, 'update', 'Basel', 'Bern', 4),
    anker(id),
    aenderung(id, 'create', null, 'Bern', 51, HERKUNFT),
  ];
}

const alsText = (belege) => belege.map((b) => anfuegeText(b)).join('');

describe('Anker-Beleg: Format (E6)', () => {
  it('trägt Kennung, Art, Zeitpunkt, Vorgang, n="0", Paket und Stand, in dieser Reihenfolge', () => {
    const marker = serialisiereBeleg(anker()).split('\n')[0];
    expect(marker).toBe(
      '|- id="r-00001" kind="anchor" at="2026-11-22T09:00:00Z" tx="50" n="0" package="pk-7f3a" revision="7"',
    );
    // Nur die beiden Zellen Benutzer und Rechner.
    expect(serialisiereBeleg(anker()).split('\n').slice(1)).toEqual([
      '| empfaenger',
      '| pc-empfaenger',
    ]);
  });

  it('übersteht den Rundlauf über Schreiben und Lesen', () => {
    const { belege, befunde } = leseBelege(anfuegeText(anker()));
    expect(befunde).toEqual([]);
    expect(belege[0]).toMatchObject({
      art: ART_ANCHOR,
      id: 'r-00001',
      vorgang: '50',
      felder: [],
      anker: { paket: 'pk-7f3a', stand: 7 },
      benutzer: 'empfaenger',
      rechner: 'pc-empfaenger',
      beschaedigt: false,
    });
  });

  it('weist einen Anker ohne Kennung, ohne Vorgang, mit Feldern oder ohne Paket und Stand ab', () => {
    expect(() => anker(null)).toThrow(/interne Kennung/);
    expect(() => anker('r-00001', { vorgang: null })).toThrow(/Vorgangs-Kennung fehlt/);
    expect(() => anker('r-00001', { felder: [{ name: 'Ort', neu: 'x' }] })).toThrow(/keine Felder/);
    expect(() => anker('r-00001', { anker: { paket: '', stand: 7 } })).toThrow(/Pakets/);
    expect(() => anker('r-00001', { anker: { paket: 'a"b', stand: 7 } })).toThrow(/Pakets/);
    expect(() => anker('r-00001', { anker: { paket: 'pk', stand: 0 } })).toThrow(/Stand/);
    expect(() => anker('r-00001', { anker: undefined })).toThrow(/Pakets/);
  });

  it('meldet einen Anker mit fehlenden Angaben oder mit Feldern beim Lesen als beschädigt', () => {
    const ohnePaket =
      '|- id="r-00001" kind="anchor" at="2026-11-22T09:00:00Z" tx="50" n="0" revision="7"\n| a\n| b\n';
    const ohneStand =
      '|- id="r-00001" kind="anchor" at="2026-11-22T09:00:00Z" tx="50" n="0" package="pk"\n| a\n| b\n';
    const mitFeld =
      '|- id="r-00001" kind="anchor" at="2026-11-22T09:00:00Z" tx="50" n="1" package="pk" revision="7"\n| Ort\n| \n| x\n| a\n| b\n';
    for (const text of [ohnePaket, ohneStand, mitFeld]) {
      const { belege, befunde } = leseBelege(text);
      expect(belege[0].beschaedigt).toBe(true);
      expect(befunde).toEqual([{ code: BELEG_CODES.anker, position: 0 }]);
    }
  });
});

describe('Anker-Beleg: Verkettung (E6)', () => {
  it('die Kette über mitgebrachte Belege, Anker und Anlege-Beleg des Empfängers ist lückenlos', () => {
    const gelesen = leseBelege(alsText(eingelesen())).belege;
    expect(pruefeVerkettung(gelesen)).toEqual({ lueckenlos: true, luecken: [] });
  });

  it('ohne den Anker zeigt dieselbe Kette am Anlege-Beleg des Empfängers eine Lücke', () => {
    // Gegenprobe: Ohne sie bliebe der Fall darüber auch dann grün, wenn die
    // Verkettung den Anlege-Beleg gar nicht gegen die Belege davor prüfte.
    const ohne = eingelesen().filter((b) => b.art !== ART_ANCHOR);
    const gelesen = leseBelege(alsText(ohne)).belege;
    expect(pruefeVerkettung(gelesen)).toEqual({
      lueckenlos: false,
      luecken: [{ grund: 'wert', feld: 'Ort', position: 2 }],
    });
  });

  it('nach dem Anker wird weiter geprüft: eine echte Lücke dahinter bleibt eine Lücke', () => {
    const belege = [...eingelesen(), aenderung('r-00001', 'update', 'Zürich', 'Genf', 52)];
    const gelesen = leseBelege(alsText(belege)).belege;
    expect(pruefeVerkettung(gelesen).luecken).toEqual([
      { grund: 'wert', feld: 'Ort', position: 4 },
    ]);
  });

  it('gehört über seine Kennung zu den Belegen seines Datensatzes und zu keinem anderen', () => {
    const gelesen = leseBelege(
      alsText([...eingelesen('r-00001'), ...eingelesen('r-00002')]),
    ).belege;
    const eins = belegeZuDatensatz(gelesen, 'r-1');
    expect(eins.map((b) => b.art)).toEqual(['create', 'update', ART_ANCHOR, 'create']);
    expect(eins.every((b) => b.id === 'r-00001')).toBe(true);
    expect(pruefeVerkettung(eins).lueckenlos).toBe(true);
  });
});

describe('Anker-Beleg: Verdichtung (E6)', () => {
  // Zehn Änderungen vor dem Anker, zehn danach, Grenze vier je Datensatz.
  function langeKette() {
    const belege = [aenderung('r-00001', 'create', null, 'w0', 1)];
    for (let i = 1; i < 10; i += 1)
      belege.push(aenderung('r-00001', 'update', `w${i - 1}`, `w${i}`, i + 1));
    belege.push(anker('r-00001'));
    belege.push(aenderung('r-00001', 'create', null, 'w9', 51, HERKUNFT));
    for (let i = 10; i < 19; i += 1)
      belege.push(aenderung('r-00001', 'update', `w${i - 1}`, `w${i}`, i + 42, HERKUNFT));
    return alsText(belege);
  }

  it('fasst nie über den Anker hinweg zusammen und lässt ihn selbst unverändert stehen', () => {
    const text = langeKette();
    const { veraendert, text: neu } = verdichte(text, { maxPerRecord: 4 });
    expect(veraendert).toBe(true);
    const gelesen = leseBelege(neu).belege;
    const i = gelesen.findIndex((b) => b.art === ART_ANCHOR);
    expect(gelesen.filter((b) => b.art === ART_ANCHOR)).toHaveLength(1);
    // Vor dem Anker steht nur die mitgebrachte Geschichte, dahinter nur die des
    // Empfängers: Kein verdichteter Beleg reicht über die Grenze.
    const vorher = gelesen.slice(0, i);
    const nachher = gelesen.slice(i + 1);
    expect(vorher.map((b) => b.art)).toEqual(['merged']);
    expect(vorher[0].verdichtung.anzahl).toBe(10);
    expect(vorher[0].felder).toEqual([{ name: 'Ort', alt: null, neu: 'w9' }]);
    // Hinter dem Anker beginnt die Spanne mit dem Anlege-Beleg des Empfängers.
    expect(nachher.map((b) => b.art)).toEqual(['merged', 'update', 'update']);
    expect(nachher[0].verdichtung.anzahl).toBe(8);
    expect(nachher[0].felder).toEqual([{ name: 'Ort', alt: null, neu: 'w16' }]);
    // Der Anker steht zeichengleich im neuen Text.
    expect(neu).toContain(serialisiereBeleg(anker('r-00001')));
    expect(pruefeVerkettung(gelesen).lueckenlos).toBe(true);
  });

  it('verdichtet keine Spanne, deren einziger Rest vor dem Anker ein einzelner Beleg wäre', () => {
    // Ein Beleg vor dem Anker, viele danach: vor dem Anker entsteht keine Spanne.
    const belege = [aenderung('r-00001', 'create', null, 'w0', 1), anker('r-00001')];
    belege.push(aenderung('r-00001', 'create', null, 'w0', 51, HERKUNFT));
    for (let i = 1; i < 12; i += 1)
      belege.push(aenderung('r-00001', 'update', `w${i - 1}`, `w${i}`, i + 51, HERKUNFT));
    const { text: neu } = verdichte(alsText(belege), { maxPerRecord: 4 });
    const gelesen = leseBelege(neu).belege;
    expect(gelesen[0].art).toBe('create');
    expect(gelesen[0].vorgang).toBe('1');
    expect(gelesen[1].art).toBe(ART_ANCHOR);
    expect(gelesen[2].art).toBe('merged');
    expect(gelesen[2].verdichtung.arten).toEqual(['create', 'update']);
  });
});

describe('Anker-Beleg: Übertragung einer Karteikarte trägt ihn ohne eigene Änderung', () => {
  let ordner = null;
  afterEach(async () => {
    if (ordner) await fsp.rm(ordner, { recursive: true, force: true });
    ordner = null;
  });

  async function bereich() {
    ordner = await fsp.mkdtemp(path.join(os.tmpdir(), 'paket-anker-'));
    const karte = path.join(ordner, 'Autoren', 'Anna.md');
    const tabelle = path.join(ordner, 'Autoren.md');
    await fsp.mkdir(path.dirname(karte), { recursive: true });
    await fsp.writeFile(belegPfadFuer(karte), alsText(eingelesen('r-00001')), 'utf8');
    return { karte, tabelle };
  }

  it('beim Löschen der Karteikarte: Anker samt Kette gehen vor den Lösch-Beleg', async () => {
    const { karte, tabelle } = await bereich();
    const loesch = anfuegeText(aenderung('r-00001', 'delete', 'Bern', null, 60, HERKUNFT));
    const gebaut = await baueBelegUebertragung(
      { karteikartePfad: karte, tabellenPfad: tabelle, loeschBeleg: loesch },
      { fsp },
    );
    expect(gebaut.ok).toBe(true);
    expect(gebaut.anzahl).toBe(4);
    const gelesen = leseBelege(gebaut.text).belege;
    expect(gelesen.map((b) => b.art)).toEqual(['create', 'update', ART_ANCHOR, 'create', 'delete']);
    expect(pruefeVerkettung(gelesen).lueckenlos).toBe(true);
  });

  it('beim Wechsel der Ablage-Form: Anker wird übertragen und beim zweiten Lauf erkannt', async () => {
    const { karte, tabelle } = await bereich();
    const erste = await baueBelegUebertragung(
      { karteikartePfad: karte, tabellenPfad: tabelle, kennung: 'r-1', ohneLoeschen: true },
      { fsp },
    );
    expect(erste.ok).toBe(true);
    expect(leseBelege(erste.text).belege.map((b) => b.art)).toEqual([
      'create',
      'update',
      ART_ANCHOR,
      'create',
    ]);
    // Der Wiederanlauf erkennt den Eintrag am letzten angefügten Beleg.
    expect(erste.angaben).toMatchObject({ vorgang: '51', id: 'r-00001', erwartet: 1 });
    await fsp.appendFile(belegPfadFuer(tabelle), erste.text, 'utf8');

    const gezaehlt = await zaehleBelegeDerTabelle(tabelle, { fsp });
    expect(gezaehlt.ok).toBe(true);
    const zweite = await baueBelegUebertragung(
      {
        karteikartePfad: karte,
        tabellenPfad: tabelle,
        kennung: 'r-1',
        ohneLoeschen: true,
        vorhanden: gezaehlt.zahl,
      },
      { fsp },
    );
    expect(zweite.ok).toBe(true);
    expect(zweite.text).toBe('');
    expect(zweite.uebergangen).toBe(4);
  });
});

// --- Teil 2: das Einlesen -----------------------------------------------------------------

describe('Anker-Belege beim Einlesen (E6)', () => {
  afterEach(() => raeumeEinlesenAuf());

  const arten = (wurzel, pfad) =>
    leseBelege(text(wurzel, pfad)).belege.map((b) => [b.art, b.id, b.vorgang]);

  it('je geliefertem Datensatz ein Anker hinter den mitgebrachten und vor dem Anlege-Beleg, in beiden Ablage-Formen', async () => {
    const a = await aufbau();
    const bericht = await liesEin(a, await paket());
    expect(bericht.ok).toBe(true);
    const tx = String(bericht.vorgang);
    // Tabellen-Form: die Beleg-Datei der Tabellen-Datei, mit mitgebrachtem Beleg.
    const library = arten(a.wurzel, 'Library.mddl');
    expect(library.slice(0, 4)).toEqual([
      ['create', 'r-00001', '41'],
      [ART_ANCHOR, 'r-00001', tx],
      [ART_ANCHOR, 'r-00002', tx],
      [ART_ANCHOR, 'r-00003', tx],
    ]);
    expect(library.slice(4).map(([art, id]) => [art, id])).toEqual([
      ['create', 'r-00001'],
      ['create', 'r-00002'],
      ['create', 'r-00003'],
    ]);
    // Tabellen-Form ohne mitgebrachte Belege: die Datei entsteht mit dem Anker.
    expect(arten(a.wurzel, 'Loans.mddl').map(([art, id]) => [art, id])).toEqual([
      [ART_ANCHOR, 'r-00001'],
      ['create', 'r-00001'],
    ]);
    // Kartei-Form: die Beleg-Datei jeder Karteikarte.
    for (const [karte, id] of [
      ['Personen/Ada.mddl', 'r-00001'],
      ['Personen/Alan.mddl', 'r-00002'],
    ])
      expect(arten(a.wurzel, karte).map(([art, k]) => [art, k])).toEqual([
        [ART_ANCHOR, id],
        ['create', id],
      ]);
  });

  it('trägt Paket, Stand, Zeitpunkt und die Identität des Empfängers, nie eine aus dem Paket', async () => {
    const a = await aufbau();
    const bericht = await liesEin(a, await paket());
    const anker = leseBelege(text(a.wurzel, 'Library.mddl')).belege.filter(
      (b) => b.art === ART_ANCHOR,
    );
    expect(anker).toHaveLength(3);
    for (const b of anker)
      expect(b).toMatchObject({
        anker: { paket: KENNUNG, stand: ANGABEN.revision },
        zeitpunkt: ZEITPUNKT,
        vorgang: String(bericht.vorgang),
        felder: [],
        benutzer: EMPFAENGER.benutzer,
        rechner: EMPFAENGER.rechner,
        beschaedigt: false,
      });
  });

  it('die Kette eines Datensatzes mit mitgebrachter Geschichte ist lückenlos', async () => {
    const a = await aufbau();
    await liesEin(a, await paket());
    const belege = leseBelege(text(a.wurzel, 'Library.mddl')).belege;
    expect(pruefeVerkettung(belegeZuDatensatz(belege, 'r-00001'))).toEqual({
      lueckenlos: true,
      luecken: [],
    });
  });
});

describe('Merk-Datei des gelieferten Stands (E5)', () => {
  afterEach(() => raeumeEinlesenAuf());

  it('nennt Paket, Zeitpunkt, Vorgang, jede gelieferte Datei und die gelieferten Definitionen', async () => {
    const a = await aufbau();
    const bericht = await liesEin(a, await paket());
    const roh = text(a.wurzel, MERK_DATEI_NAME);
    expect(roh.endsWith('}\n')).toBe(true);
    expect(roh.includes('\r')).toBe(false);
    const merk = JSON.parse(roh);
    expect(merk).toMatchObject({
      schemaVersion: MERK_SCHEMA_VERSION,
      package: {
        id: KENNUNG,
        revision: ANGABEN.revision,
        name: ANGABEN.name,
        version: ANGABEN.version,
        created: ANGABEN.created,
        program: ANGABEN.program,
      },
      importedAt: ZEITPUNKT,
      transaction: String(bericht.vorgang),
    });
    expect(merk.files.map((f) => f.path)).toContain('Library•part-00002.md');
    expect(merk.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256))).toBe(true);
    expect(Object.keys(merk.tables)).toEqual(['Library', 'Loans', 'Personen']);
    expect(merk.tables.Personen.storage).toBe('cards');
    expect(merk.tables.Library.storage).toBe('table');
    // Der Behälter, wie ihn das Paket lieferte: vor dem Setzen der Herkunft.
    expect(merk.tables.Library.definition.fields.every((f) => f.origin === undefined)).toBe(true);
  });

  it('der Leser nennt die Angaben der Übersicht', async () => {
    const a = await aufbau();
    await liesEin(a, await paket());
    expect(await leseMerkDatei(a.wurzel)).toEqual({
      zustand: MERK_ZUSTAENDE.gelesen,
      paket: {
        name: ANGABEN.name,
        version: ANGABEN.version,
        revision: ANGABEN.revision,
        importedAt: ZEITPUNKT,
      },
    });
  });

  it('der Leser ist fehlertolerant: fehlt, unlesbar, unbekannte Fassung', async () => {
    const leer = await aufbau();
    expect(await leseMerkDatei(leer.wurzel)).toEqual({
      zustand: MERK_ZUSTAENDE.fehlt,
      paket: null,
    });
    // 3E-000269 (Review): eine unbekannte Fassung mit sonst gültigem Inhalt, damit
    // allein die Fassungs-Prüfung des Lesers abweist.
    const unbekannteFassung = JSON.stringify({
      schemaVersion: 99,
      package: { id: KENNUNG, revision: 3, name: 'Library', version: '1.0' },
      importedAt: ZEITPUNKT,
    });
    const faelle = ['{ kein JSON', '{"schemaVersion": 3, "package": {}}', '[]', unbekannteFassung];
    for (const inhalt of faelle) {
      const a = await aufbau({ vorher: (w) => lege(w, MERK_DATEI_NAME, inhalt) });
      expect(await leseMerkDatei(a.wurzel)).toEqual({
        zustand: MERK_ZUSTAENDE.unlesbar,
        paket: null,
      });
    }
  });

  it('liegt im Ziel schon eine Merk-Datei, weist die Vorschau ab', async () => {
    const a = await aufbau({ vorher: (w) => lege(w, MERK_DATEI_NAME, '{}\n') });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: await paket() });
    expect(plan).toMatchObject({ ok: false, code: C.merkDateiVorhanden, pfad: MERK_DATEI_NAME });
    expect(text(a.wurzel, MERK_DATEI_NAME)).toBe('{}\n');
  });

  it('liegt im Ziel schon eine neue Beleg-Datei, nennt die Vorschau sie bei den Namen', async () => {
    const a = await aufbau({ vorher: (w) => lege(w, 'Loans.mddl', '') });
    const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad: await paket() });
    expect(plan).toMatchObject({ ok: false, code: C.nameVorhanden });
    expect(plan.faelle).toEqual([{ pfad: 'Loans.mddl', vorhanden: ['Loans.mddl'] }]);
    // 3E-000269 (Review): Die vorhandene Datei bleibt nach der Abweisung unverändert.
    expect(text(a.wurzel, 'Loans.mddl')).toBe('');
  });

  it('der Rückweg legt Merk-Datei und neue Beleg-Dateien in den Papierkorb', async () => {
    const a = await aufbau({
      schnittstelle: () => ({
        fuehreAuftragAus: async () => ({ ok: false, code: 'abgewiesen', lagen: [] }),
      }),
    });
    const bericht = await liesEin(a, await paket());
    expect(bericht).toMatchObject({ ok: false, code: C.datenAbgewiesen });
    expect(bericht.rueckweg).toMatchObject({ ok: true });
    for (const p of [MERK_DATEI_NAME, 'Loans.mddl', 'Library.mddl', 'Personen/Ada.mddl'])
      expect(da(a.wurzel, p)).toBe(false);
    const imKorb = (await fsp.readdir(a.korb)).join('\n');
    expect(imKorb).toContain(MERK_DATEI_NAME);
    expect(imKorb).toContain('Loans.mddl');
  });

  it('ein erneutes Ausgeben nimmt sie nicht auf (S1)', () => {
    expect(paketArtVon(MERK_DATEI_NAME)).toBeNull();
  });
});

// 4T-002773 (E3): Feld-Zuordnung seit Fassung 2; das Einlesen schreibt Fassung 3
// (4T-002774, E7), der Leser kennt die Fassungen 1 bis 3.
// 3E-000269 (Review): Überschrift von «Fassung 2» auf «ab Fassung 2» richtiggestellt.
describe('Merk-Datei ab Fassung 2: Feld-Zuordnung (4T-002773, E3)', () => {
  afterEach(() => raeumeEinlesenAuf());
  const zeile = (row, name) => ({
    row,
    package: name,
    local: name,
    state: ZEILEN_ZUSTAENDE.linked,
    touched: [],
  });
  const tabelle = (mehr = {}) => ({
    storage: 'table',
    definition: { fields: [{ name: 'a' }] },
    localStep: 0,
    fields: [zeile(1, 'a')],
    orderTouched: false,
    declined: [],
    ...mehr,
  });
  const inhalt = (tables, schemaVersion = 2) => ({
    schemaVersion,
    package: { id: KENNUNG, revision: 3, name: 'Library', version: '1.0' },
    importedAt: ZEITPUNKT,
    tables,
  });

  it('das Einlesen legt je Tabelle Stand und je geliefertem Feld eine Zeile linked an', async () => {
    const a = await aufbau();
    await liesEin(a, await paket());
    const merk = JSON.parse(text(a.wurzel, MERK_DATEI_NAME));
    expect(merk.schemaVersion).toBe(3);
    expect(merk.tables.Personen.path).toBe('Personen/Personen.md');
    expect(merk.tables.Library).toMatchObject({
      path: 'Library.md',
      localStep: 0,
      fields: [zeile(1, 'title'), zeile(2, 'pages')],
      orderTouched: false,
      declined: [],
    });
    expect(merk.tables.Personen.fields.map((z) => z.row)).toEqual([1, 2]);
    const stand = await leseMerkStand(a.wurzel);
    expect(stand).toMatchObject({ zustand: MERK_ZUSTAENDE.gelesen, fassung: 3 });
    expect(stand.text).toBe(text(a.wurzel, MERK_DATEI_NAME));
    expect(Object.keys(stand.zuordnung)).toEqual(['Library', 'Loans', 'Personen']);
  });

  it('der Stand des Empfängers ist die Länge der gelieferten Schritt-Liste', async () => {
    const a = await aufbau();
    const schritte = '  schemaSteps:\n    - n: 1\n      op: setRequired\n      field: title\n';
    await liesEin(
      a,
      await paket({
        'Library.md': LIBRARY_KOPF.replace('  key: title\n', `  key: title\n${schritte}`),
      }),
    );
    expect(JSON.parse(text(a.wurzel, MERK_DATEI_NAME)).tables.Library.localStep).toBe(1);
  });

  it('Fassung 1 bleibt für die Übersicht lesbar und hat keine Zuordnung', async () => {
    const roh = inhalt(undefined, 1);
    delete roh.tables;
    const a = await aufbau({ vorher: (w) => lege(w, MERK_DATEI_NAME, JSON.stringify(roh)) });
    expect((await leseMerkDatei(a.wurzel)).zustand).toBe(MERK_ZUSTAENDE.gelesen);
    expect(await leseMerkStand(a.wurzel)).toMatchObject({
      zustand: MERK_ZUSTAENDE.gelesen,
      fassung: 1,
      zuordnung: null,
      grund: ZUORDNUNG_GRUENDE.fassung1,
    });
  });

  it('nimmt eine stimmige Zuordnung an, auch mit nicht übernommenen Änderungen', () => {
    const t = tabelle({
      fields: [
        { ...zeile(1, 'a'), touched: ['name', 'type'] },
        { row: 3, package: 'b', local: null, state: ZEILEN_ZUSTAENDE.notArrived, touched: [] },
      ],
      orderTouched: true,
      declined: [
        { row: 1, aspect: 'type', kind: 'touched', step: 4 },
        { row: null, aspect: 'order', kind: 'touched', step: 5 },
        { row: 3, aspect: 'exists', kind: 'sameName', step: 2 },
      ],
    });
    expect(zuordnungAus(inhalt({ T: t })).zuordnung.T).toEqual(t);
  });

  it.each([
    ['Zeile ohne Kennung', { fields: [{ ...zeile(1, 'a'), row: 0 }] }],
    ['doppelte Kennung', { fields: [zeile(1, 'a'), zeile(1, 'b')] }],
    ['unbekannter Zustand', { fields: [{ ...zeile(1, 'a'), state: 'weg' }] }],
    ['linked ohne Namen', { fields: [{ ...zeile(1, 'a'), local: null }] }],
    [
      'gelöscht mit Namen',
      { fields: [{ ...zeile(1, 'a'), state: ZEILEN_ZUSTAENDE.deletedByRecipient }] },
    ],
    ['unbekannter Aspekt', { fields: [{ ...zeile(1, 'a'), touched: ['order'] }] }],
    ['doppelter Aspekt', { fields: [{ ...zeile(1, 'a'), touched: ['name', 'name'] }] }],
    ['Stand negativ', { localStep: -1 }],
    ['Reihenfolge kein Wahrheitswert', { orderTouched: 'nein' }],
    ['Ablage-Form unbekannt', { storage: 'ordner' }],
    ['Ablehnung ohne Zeile', { declined: [{ row: 9, aspect: 'name', kind: 'k', step: 1 }] }],
    ['Reihenfolge mit Zeile', { declined: [{ row: 1, aspect: 'order', kind: 'k', step: 1 }] }],
    [
      'zwei Ablehnungen je Zeile und Aspekt',
      {
        declined: [
          { row: 1, aspect: 'name', kind: 'k', step: 1 },
          { row: 1, aspect: 'name', kind: 'k', step: 2 },
        ],
      },
    ],
  ])('weist eine fehlerhafte Zuordnung als Ganzes ab: %s', (_fall, mehr) => {
    expect(zuordnungAus(inhalt({ T: tabelle(mehr) }))).toEqual({
      zuordnung: null,
      grund: ZUORDNUNG_GRUENDE.fehlerhaft,
    });
  });

  it('eine unbekannte Fassung ist unlesbar', async () => {
    const a = await aufbau({
      vorher: (w) => lege(w, MERK_DATEI_NAME, JSON.stringify(inhalt({}, 4))),
    });
    expect(await leseMerkStand(a.wurzel)).toMatchObject({ zustand: MERK_ZUSTAENDE.unlesbar });
  });
});

describe('Kanäle der Übersicht: Herkunft aus dem Paket (E7)', () => {
  const kanaele = (wurzel, sicht) => {
    const k = new Map();
    registerDatabaseIpc((name, fn) => k.set(name, fn), {
      areaRootForEvent: (event) => (event && event.wurzel) || null,
      backlinks: {
        ensureIndexForDemand: () => {},
        datenbankSicht: () => ({ status: 'ready', meta: { wurzel }, sicht }),
        bufferTextFor: () => null,
      },
      isMarkdownPath: (p) => /\.md$/i.test(p),
      schreibSchnittstelle: {
        fuehreAuftragAus: async () => ({}),
        eroeffneNeuanlage: async () => ({}),
      },
      datenbankAktiv: () => true,
    });
    return k;
  };
  const TABELLE =
    '---\ndb-table:\n  fields:\n    - name: a\n      origin: package\n    - name: b\n---\n';

  async function bereichMit(merk) {
    const wurzel = await fsp.mkdtemp(path.join(os.tmpdir(), 'em4me-anker-kanal-'));
    ordner.push(wurzel);
    const tabelle = path.join(wurzel, 'Liste.md');
    await fsp.writeFile(tabelle, TABELLE, 'utf8');
    if (merk !== null) await fsp.writeFile(path.join(wurzel, MERK_DATEI_NAME), merk, 'utf8');
    const sicht = { dbKindsPerFile: new Map([[tabelle, ['table']]]) };
    return { wurzel, tabelle, k: kanaele(wurzel, sicht) };
  }
  const ordner = [];
  afterEach(async () => {
    for (const o of ordner.splice(0)) await fsp.rm(o, { recursive: true, force: true });
  });
  const ereignis = (wurzel) => ({ wurzel, sender: { id: 1 } });
  const MERK = JSON.stringify({
    schemaVersion: MERK_SCHEMA_VERSION,
    package: { id: KENNUNG, revision: 3, name: 'Library', version: '1.0' },
    importedAt: ZEITPUNKT,
  });

  it('database:overview nennt das Paket aus der Merk-Datei, ohne sie null', async () => {
    const mit = await bereichMit(MERK);
    const ueberblick = await mit.k.get('database:overview')(ereignis(mit.wurzel), {});
    expect(ueberblick.paket).toEqual({
      name: 'Library',
      version: '1.0',
      revision: 3,
      importedAt: ZEITPUNKT,
    });
    expect(ueberblick.paketUnlesbar).toBeUndefined();
    const ohne = await bereichMit(null);
    expect((await ohne.k.get('database:overview')(ereignis(ohne.wurzel), {})).paket).toBeNull();
  });

  it('database:overview meldet eine unlesbare Merk-Datei', async () => {
    const b = await bereichMit('{ kaputt');
    const ueberblick = await b.k.get('database:overview')(ereignis(b.wurzel), {});
    expect(ueberblick).toMatchObject({ paket: null, paketUnlesbar: true });
  });

  it('database:table reicht die Angabe origin am Feld durch', async () => {
    const b = await bereichMit(null);
    const def = await b.k.get('database:table')(ereignis(b.wurzel), { tabelle: 'Liste' });
    expect(def.gefunden).toBe(true);
    expect(def.fields.map((f) => [f.name, f.origin])).toEqual([
      ['a', 'package'],
      ['b', undefined],
    ]);
  });
});
