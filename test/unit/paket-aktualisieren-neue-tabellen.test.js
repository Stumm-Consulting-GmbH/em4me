// 4T-002929 (Epic 3E-000269, Entwurf E1, E2, E8 und E9): Eine Aktualisierung
// legt Tabellen an, die der Empfänger noch nicht hat, mit den Bausteinen des
// Einlesens, an echten Bereichen im Dateisystem.
//
// Grundlage jedes Falls: ein Bereich nach dem echten Einlesen der Fassung 3 der
// Bibliothek, die allein die Tabelle «Library» trägt (Tabellen-Form mit
// Folge-Segment und mitgebrachten Belegen). Die Fassung 4 liefert dazu «Loans»
// (Tabellen-Form, verweist auf «Library» und «Personen») und «Personen»
// (Kartei-Form mit zwei Karteikarten) als neue Tabellen. Die Aktualisierung läuft
// über einem echten Schema-Auftrag an derselben Sicht wie das Einlesen.
import { describe, it, expect, afterEach } from 'vitest';

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  erzeugeSchemaAuftrag,
  SCHEMA_CODES,
  OPERATION_DEFINIEREN,
} from '../../src/main/database/schema-auftrag.js';
import { erzeugePaketAktualisierung } from '../../src/main/database/paket-aktualisieren.js';
import {
  ergebnisDerAnlage,
  datensaetzeDerLieferung,
} from '../../src/main/database/paket-aktualisieren-neue-tabellen.js';
import { erzeugeDatenSchritt } from '../../src/main/database/paket-aktualisieren-daten.js';
import { ARTEN, erzeugeMarken } from '../../src/main/database/paket-einlesen-marke.js';
import { AKTUALISIEREN_CODES } from '../../src/main/database/paket-aktualisieren-felder.js';
import { EINLESE_CODES } from '../../src/main/database/paket-einlesen-plan.js';
import {
  anspruchAbgewiesen,
  absolut,
  PFAD_AUSSERHALB,
} from '../../src/main/database/paket-einlesen-codes.js';
import { trageSchemaSchrittEin } from '../../src/main/database/schema-schritt-eintrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { LAGEN } from '../../src/main/database/record-auftrag-pruefung.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { baueBeleg, anfuegeText } from '../../src/shared/database/change-record.js';

import {
  raeumeEinlesenAuf,
  aufbau,
  liesEin,
  paket,
  paketDateien,
  karte,
  steckbrief,
  lege,
  bestand,
  text,
  da,
  kennungen,
  ANGABEN,
  KENNUNG,
  KONFIG,
  ZEITPUNKT,
  HERKUNFT,
  enc,
  sha,
  tempOrdner,
} from './paket-einlesen-aufbau.js';
import { setzeUhrVersatzAus } from '../uhr-versatz.js';

// Der Fall «beansprucht die Marke» der Datensätze rechnet das Alter der Marken-Datei (Datei-Zeit)
// gegen die Sperr-Frist mit der Uhr; die verschobene Uhr des Gates test:uhr
// erreicht Datei-Zeiten nicht (test/README.md, Regel 33, «Zwei Uhren in einem Fall»).
setzeUhrVersatzAus('vergleicht die Uhr mit Datei-Zeiten (Alter der Marke gegen die Sperr-Frist)');

const ALLE_RECHTE = async () => ({ status: 'ready', rolle: null, rechte: {} });

// Fassung 3 ohne die beiden späteren Tabellen und ohne Maske.
const OHNE_SPAETERE = {
  'Loans.md': null,
  'Personen/Personen.md': null,
  'Personen/Ada.md': null,
  'Personen/Alan.md': null,
  'Library Form.md': null,
};

let verwaltungen = [];
afterEach(async () => {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  await raeumeEinlesenAuf();
});

// Ein Bereich nach dem Einlesen der Fassung 3, nur mit «Library». Ohne `rollen`
// trägt sein Steckbrief keine Rollen, und jedes Recht ist frei; mit ihnen gilt
// die Vorgabe-Rolle, die in neuen Tabellen nichts anlegen darf.
async function eingelesen({ rollen = false, ...optionen } = {}) {
  const a = await aufbau(optionen);
  const pfad = await paket(
    { ...OHNE_SPAETERE, 'Library Database.md': steckbrief({ rollen }) },
    { data: { tables: ['Library'] } },
  );
  const ergebnis = await liesEin(a, pfad);
  expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
  return a;
}

const behaelterIn = (text) => extractFrontmatter(text).data['db-table'];

// Die Lieferung der Fassung 4: «Library» wie bisher, «Loans» und «Personen» neu.
// `tabellen` ersetzt einzelne Tabellen-Einträge, `mehr` ergänzt Dateien des Pakets.
function lieferung({ tabellen = {}, mehr = {}, angaben = {}, falsch = [] } = {}) {
  const texte = { ...paketDateien(), ...mehr };
  const dateienVon = (pfade) => pfade.map((pfad) => ({ pfad, text: texte[pfad] }));
  const files = Object.entries(texte)
    .filter(([, inhalt]) => typeof inhalt === 'string')
    .map(([pfad, inhalt]) => ({
      path: pfad,
      sha256: falsch.includes(pfad) ? '0'.repeat(64) : sha(enc(inhalt)),
    }));
  const alle = {
    Library: {
      storage: 'table',
      behaelter: behaelterIn(texte['Library.md']),
      dateien: dateienVon(['Library.md', 'Library•part-00002.md', 'Library.mddl']),
    },
    Loans: {
      storage: 'table',
      behaelter: behaelterIn(texte['Loans.md']),
      dateien: dateienVon(['Loans.md']),
    },
    Personen: {
      storage: 'cards',
      behaelter: behaelterIn(texte['Personen/Personen.md']),
      dateien: dateienVon(['Personen/Personen.md', 'Personen/Ada.md', 'Personen/Alan.md']),
    },
  };
  for (const [name, wert] of Object.entries(tabellen)) {
    if (wert === null) delete alle[name];
    else alle[name] = { ...alle[name], ...wert };
  }
  return {
    beschreibung: { ...ANGABEN, revision: 4, version: '1.1', files, ...angaben },
    tabellen: alle,
  };
}

// Der Datenschritt an der echten Schreib-Schnittstelle des Bereichs; `schnittstelle`
// umhüllt sie, um den zweiten Auftrag scheitern zu lassen.
function datenSchritt(a, { schnittstelle, marken = neueDatenMarken() } = {}) {
  return erzeugeDatenSchritt({
    schreibSchnittstelle: schnittstelle
      ? schnittstelle(a.schreibSchnittstelle)
      : a.schreibSchnittstelle,
    trageNach: a.index.trageNach,
    marken,
  });
}

function neueDatenMarken(zusatz = {}) {
  return erzeugeMarken({
    ...KONFIG,
    herkunft: () => HERKUNFT,
    art: ARTEN.aktualisieren,
    ...zusatz,
  });
}

// Die Aktualisierung über einem echten Schema-Auftrag an der Sicht des Bereichs.
// `daten: null` lässt den Datenschritt weg; `klammerHuelle` umhüllt die Klammer.
function strecke(
  a,
  {
    rechteFuer = ALLE_RECHTE,
    ungespeichert = () => false,
    daten = datenSchritt(a),
    klammerHuelle = (k) => k,
  } = {},
) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  verwaltungen.push(verwaltung);
  const klammer = klammerHuelle(
    erzeugeAbsichtsProtokoll({ sperrVerwaltung: verwaltung, ...KONFIG }),
  );
  const schema = erzeugeSchemaAuftrag({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: klammer,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung: verwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (v) => klammer.laeuft(v),
    }),
    erweiterungAktiv: () => true,
    rechteFuer,
    ungespeichert,
    tabellenSicht: a.index.tabellenSicht,
    trageSchrittEin: trageSchemaSchrittEin,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
  });
  return erzeugePaketAktualisierung({ schemaAuftrag: schema, ...(daten ? { daten } : {}) });
}

describe('Neue Tabellen in der Vorschau der Aktualisierung (E1, E2, E9)', () => {
  it('plant beide Ablage-Formen mit ihren Datensätzen und schreibt nichts', async () => {
    const a = await eingelesen();
    const vorher = bestand(a.wurzel);
    const v = await strecke(a).vorschau(a.wurzel, { lieferung: lieferung() });
    expect(v.ok, JSON.stringify(v)).toBe(true);
    expect(v.neueTabellen).toEqual(['Loans', 'Personen']);
    expect(v.tabellenAnlage).toEqual([
      { name: 'Loans', pfad: 'Loans.md', storage: 'table', datensaetze: 1 },
      { name: 'Personen', pfad: 'Personen/Personen.md', storage: 'cards', datensaetze: 2 },
    ]);
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('führt ohne neue Tabelle eine leere Anlage', async () => {
    const a = await eingelesen();
    const l = lieferung({ tabellen: { Loans: null, Personen: null } });
    const v = await strecke(a).vorschau(a.wurzel, { lieferung: l });
    expect(v.ok, JSON.stringify(v)).toBe(true);
    expect(v.tabellenAnlage).toEqual([]);
  });

  it('weist eine neue Tabelle ohne ihre Dateien ab', async () => {
    const a = await eingelesen();
    const l = lieferung({ tabellen: { Personen: { dateien: undefined } } });
    expect(await strecke(a).vorschau(a.wurzel, { lieferung: l })).toMatchObject({
      ok: false,
      code: AKTUALISIEREN_CODES.neueTabelleOhneDateien,
      tabelle: 'Personen',
    });
  });

  it('weist eine neue Tabelle mit falscher Ablage-Form ab', async () => {
    const a = await eingelesen();
    const l = lieferung({ tabellen: { Personen: { storage: 'table' } } });
    expect(await strecke(a).vorschau(a.wurzel, { lieferung: l })).toMatchObject({
      ok: false,
      code: AKTUALISIEREN_CODES.neueTabelleUngueltig,
      tabelle: 'Personen',
    });
  });

  it('weist eine Datei ohne Rolle in der Tabelle ab', async () => {
    const a = await eingelesen();
    const maske = ['---', 'db-form:', '  table: Loans', '---', ''].join('\n');
    const l = lieferung({ mehr: { 'Loans Form.md': maske } });
    l.tabellen.Loans.dateien.push({ pfad: 'Loans Form.md', text: maske });
    expect(await strecke(a).vorschau(a.wurzel, { lieferung: l })).toMatchObject({
      ok: false,
      code: AKTUALISIEREN_CODES.neueTabelleUngueltig,
      tabelle: 'Loans',
    });
  });

  it('weist eine Datei mit abweichender Prüfsumme als Form-Fehler ab', async () => {
    const a = await eingelesen();
    const l = lieferung({ falsch: ['Personen/Ada.md'] });
    expect(await strecke(a).vorschau(a.wurzel, { lieferung: l })).toMatchObject({
      ok: false,
      code: SCHEMA_CODES.form,
    });
  });

  it('weist einen gleichen Namen im Bereich ab und schreibt nichts', async () => {
    const a = await eingelesen({ vorher: (w) => lege(w, 'Archiv/Loans.md', '# Alte Ausleihen\n') });
    const vorher = bestand(a.wurzel);
    const v = await strecke(a).vorschau(a.wurzel, { lieferung: lieferung() });
    expect(v).toMatchObject({ ok: false, code: EINLESE_CODES.nameVorhanden });
    expect(v.faelle).toEqual([{ pfad: 'Loans.md', vorhanden: ['Archiv/Loans.md'] }]);
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('weist mitgebrachte Belege ohne Beleg-Angabe der Beschreibung ab', async () => {
    const a = await eingelesen();
    const l = lieferung({ angaben: { changeRecords: 'none' } });
    expect(await strecke(a).vorschau(a.wurzel, { lieferung: l })).toMatchObject({
      ok: false,
      code: EINLESE_CODES.belegeOhneAngabe,
      pfad: 'Library.mddl',
    });
  });

  it('prüft eine neue Karteikarte gegen den Bestand des Pakets', async () => {
    const a = await eingelesen();
    const doppelt = karte('r-00001', 'Grace', 'Arlington');
    const l = lieferung({ mehr: { 'Personen/Grace.md': doppelt } });
    l.tabellen.Personen.dateien.push({ pfad: 'Personen/Grace.md', text: doppelt });
    expect(await strecke(a).vorschau(a.wurzel, { lieferung: l })).toMatchObject({
      ok: false,
      code: EINLESE_CODES.datenRegelwidrig,
    });
  });

  // Sicherheits-Review: Die volle Pfad-Prüfung des Pakets läuft vor jedem
  // Datei-Zugriff. `..` und ein führender Punkt scheitern schon an der
  // Datei-Art, `\` und `:` an der Zeichen-Prüfung; diese beiden Fälle fängt
  // allein die Pfad-Prüfung. Ein Punkt am Segment-Ende ist unter Windows ein
  // anderer Name für denselben Ordner; dort liegt eine Datei, die ein Zugriff
  // vor der Prüfung als «Name vorhanden» verriete. Ein Gerätename öffnet unter
  // Windows ein Gerät; dort wird nichts angelegt.
  for (const [pfad, liegtDa] of [
    ['Loans./Draussen.md', true],
    ['Loans/CON.md', false],
  ])
    it(`weist eine Datei einer neuen Tabelle am Pfad ${pfad} als Form-Fehler ab`, async () => {
      const a = await eingelesen();
      if (liegtDa) {
        const ziel = path.resolve(a.wurzel, pfad);
        fs.mkdirSync(path.dirname(ziel), { recursive: true });
        fs.writeFileSync(ziel, 'liegt schon da');
      }
      const vorher = bestand(a.wurzel);
      const beleg = 'beleg';
      const l = lieferung({ mehr: { [pfad]: beleg } });
      l.tabellen.Loans.dateien.push({ pfad, text: beleg });
      expect(await strecke(a).vorschau(a.wurzel, { lieferung: l })).toMatchObject({
        ok: false,
        code: SCHEMA_CODES.form,
      });
      expect(bestand(a.wurzel)).toEqual(vorher);
    });
});

// Vorschau und Anwenden mit der Signatur der Vorschau.
async function wendeAn(a, l, optionen) {
  const s = strecke(a, optionen);
  const v = await s.vorschau(a.wurzel, { lieferung: l });
  if (!v.ok) return v;
  return s.wende(a.wurzel, { lieferung: l, signatur: v.signatur });
}

// Die Vorschau mit allen Rechten, das Anwenden mit den gegebenen: Was hier
// abweist, prüft das Anwenden selbst unter seinen Sperren.
async function wendeNachFreierVorschau(a, l, optionen) {
  const v = await strecke(a).vorschau(a.wurzel, { lieferung: l });
  expect(v.ok, JSON.stringify(v)).toBe(true);
  return strecke(a, optionen).wende(a.wurzel, { lieferung: l, signatur: v.signatur });
}

// Ein mitgebrachter Beleg der neuen Tabelle «Loans» mit der Vorgangs-Kennung 99.
const LOANS_BELEGE = anfuegeText(
  baueBeleg({
    art: 'create',
    id: 'r-00001',
    zeitpunkt: '2026-11-21T10:00:00Z',
    vorgang: 99,
    felder: [],
    herkunft: { benutzer: 'anna' },
  }),
);

describe('Neue Tabellen beim Anwenden der Aktualisierung: Struktur (E3)', () => {
  it('legt beide Ablage-Formen samt Datensätzen an, mit Anker-Belegen und Merk-Eintrag', async () => {
    const a = await eingelesen();
    const daten = datenSchritt(a);
    const r = await wendeAn(a, lieferung(), { daten });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    // E6: je neuer Tabelle geplant und angelegt; `daten` null, weil alle stehen.
    expect(r.tabellenAnlage.map((t) => [t.name, t.storage, t.datensaetze, t.angelegt])).toEqual([
      ['Loans', 'table', 1, 1],
      ['Personen', 'cards', 2, 2],
    ]);
    expect(r.daten).toBeNull();
    // E4: Struktur aus der Klammer, Datensätze aus dem zweiten Auftrag.
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001']);
    expect(text(a.wurzel, 'Personen/Ada.md')).toContain('db-record: r-00001');
    expect(text(a.wurzel, 'Personen/Alan.md')).toContain('db-record: r-00002');
    expect(text(a.wurzel, 'Personen/Ada.md')).toContain('# Ada');
    // E5: Die Marke ist nach dem Gelingen fort.
    expect(await daten.offeneDaten(a.wurzel)).toEqual([]);
    // Anker-Belege tragen die Kennung des Pakets.
    for (const beleg of ['Loans.mddl', 'Personen/Ada.mddl', 'Personen/Alan.mddl'])
      expect(text(a.wurzel, beleg)).toContain(KENNUNG);
    // Die Merk-Datei kennt die neuen Tabellen unter dem Vorgang der Aktualisierung.
    const merk = JSON.parse(text(a.wurzel, 'Area_Package.mdda'));
    expect(merk.transaction).toBe(String(r.vorgang));
    expect(merk.package.revision).toBe(4);
    expect(merk.tables.Loans).toMatchObject({ storage: 'table', path: 'Loans.md' });
    const personen = { storage: 'cards', path: 'Personen/Personen.md' };
    expect(merk.tables.Personen).toMatchObject(personen);
    expect(Object.keys(merk.tables).sort()).toEqual(['Library', 'Loans', 'Personen']);
  });

  it('hebt den Zähler über die Vorgangs-Kennung eines mitgebrachten Belegs der neuen Tabelle', async () => {
    const a = await eingelesen();
    const l = lieferung({ mehr: { 'Loans.mddl': LOANS_BELEGE } });
    l.tabellen.Loans.dateien.push({ pfad: 'Loans.mddl', text: LOANS_BELEGE });
    const r = await wendeAn(a, l);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.vorgang).toBeGreaterThan(99);
    // Der mitgebrachte Beleg steht vorn, der Anker dahinter.
    const belege = text(a.wurzel, 'Loans.mddl');
    expect(belege.startsWith(LOANS_BELEGE)).toBe(true);
    expect(belege.slice(LOANS_BELEGE.length)).toContain(KENNUNG);
  });

  it('verlangt «Definieren» am Namen jeder neuen Tabelle und schreibt ohne das Recht nichts', async () => {
    const a = await eingelesen();
    const vorher = bestand(a.wurzel);
    const nurLibrary = async () => ({
      status: 'ready',
      rolle: 'leser',
      rechte: {
        Library: { [OPERATION_DEFINIEREN]: true },
        Personen: { [OPERATION_DEFINIEREN]: true },
      },
    });
    const abgewiesen = { ok: false, code: SCHEMA_CODES.nichtErlaubt, tabelle: 'Loans' };
    const v = await strecke(a, { rechteFuer: nurLibrary }).vorschau(a.wurzel, {
      lieferung: lieferung(),
    });
    expect(v).toMatchObject(abgewiesen);
    const r = await wendeNachFreierVorschau(a, lieferung(), { rechteFuer: nurLibrary });
    expect(r).toMatchObject(abgewiesen);
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('legt mit dem Recht an jeder neuen Tabelle an', async () => {
    const a = await eingelesen();
    const recht = { [OPERATION_DEFINIEREN]: true };
    const alle = async () => ({
      status: 'ready',
      rolle: 'leser',
      rechte: { Library: recht, Loans: recht, Personen: recht },
    });
    const r = await wendeNachFreierVorschau(a, lieferung(), { rechteFuer: alle });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(da(a.wurzel, 'Loans.md')).toBe(true);
  });

  it('weist bei nicht bestimmbaren Rechten ab und schreibt nichts', async () => {
    const a = await eingelesen();
    const vorher = bestand(a.wurzel);
    const r = await wendeNachFreierVorschau(a, lieferung(), {
      rechteFuer: async () => ({ status: 'unavailable' }),
    });
    expect(r).toMatchObject({ ok: false, code: SCHEMA_CODES.rechteNichtBestimmbar });
    expect(bestand(a.wurzel)).toEqual(vorher);
  });

  it('meldet eine nach der Planung entstandene Datei als gleichen Namen und schreibt nichts', async () => {
    const a = await eingelesen();
    const vorher = bestand(a.wurzel);
    const ziel = path.join(a.wurzel, 'Loans.md');
    // Die Frage nach ungespeicherten Änderungen fällt nach der Planung unter den
    // Sperren; dort entsteht die Datei, die die Klammer danach vorfindet.
    const ungespeichert = (pfad) => {
      if (path.resolve(pfad) === path.resolve(ziel) && !fs.existsSync(ziel))
        fs.writeFileSync(ziel, '# Fremd\n');
      return false;
    };
    const r = await wendeNachFreierVorschau(a, lieferung(), { ungespeichert });
    expect(r).toMatchObject({
      ok: false,
      code: EINLESE_CODES.nameVorhanden,
      faelle: [{ pfad: 'Loans.md', vorhanden: [] }],
    });
    // Außer der fremden Datei ist nichts hinzugekommen, und sie ist unberührt.
    expect(bestand(a.wurzel)).toEqual([...vorher, 'Loans.md'].sort());
    expect(text(a.wurzel, 'Loans.md')).toBe('# Fremd\n');
  });

  it('meldet eine inzwischen vorhandene neue Datei der Klammer als gleichen Namen', () => {
    const wurzel = path.resolve('bereich');
    const neu = { dateien: [{ pfad: 'Personen/Ada.md' }] };
    const klammer = {
      ok: false,
      lagen: [{ datei: path.join(wurzel, 'Personen', 'Ada.md'), grund: 'exists' }],
    };
    expect(ergebnisDerAnlage(wurzel, neu, klammer)).toMatchObject({
      ok: false,
      code: EINLESE_CODES.nameVorhanden,
      faelle: [{ pfad: 'Personen/Ada.md', vorhanden: [] }],
    });
    const anders = { ok: false, code: 'gesperrt', lagen: [] };
    expect(ergebnisDerAnlage(wurzel, neu, anders)).toBe(anders);
    // Eine vorhandene Datei außerhalb der neuen Tabellen bleibt die Lage der Klammer.
    const maske = {
      ok: false,
      lagen: [{ datei: path.join(wurzel, 'Library Form.md'), grund: 'exists' }],
    };
    expect(ergebnisDerAnlage(wurzel, neu, maske)).toBe(maske);
  });
});

// Eine Schreib-Schnittstelle, deren erste `anzahl` Aufträge scheitern.
const scheitertErst =
  (anzahl = 1) =>
  (echt) => {
    let rest = anzahl;
    return {
      ...echt,
      fuehreAuftragAus: async (...argumente) => {
        if (rest > 0) {
          rest -= 1;
          return { ok: false, code: 'probeAbbruch', lagen: [] };
        }
        return echt.fuehreAuftragAus(...argumente);
      },
    };
  };

const TABELLEN_DER_MARKE = [
  { name: 'Loans', pfad: 'Loans.md', datensaetze: 1 },
  { name: 'Personen', pfad: 'Personen/Personen.md', datensaetze: 2 },
];

// Eine Aktualisierung, deren zweiter Auftrag scheitert; die Marke bleibt stehen.
async function mitStehenderMarke() {
  const a = await eingelesen();
  const daten = datenSchritt(a, { schnittstelle: scheitertErst(1) });
  const l = lieferung();
  const r = await wendeAn(a, l, { daten });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  return { a, daten, l, r };
}

describe('Neue Tabellen beim Anwenden der Aktualisierung: Datensätze (E4, E5, E6)', () => {
  it('legt in einer vorhandenen Tabelle keinen Datensatz an, auch wenn ihre Lieferung welche trägt', async () => {
    const a = await eingelesen();
    // Kopf-Datei und, falls das Einlesen eines angelegt hat, Folge-Segmente.
    const segmente = bestand(a.wurzel).filter((p) => /^Library(•part-\d+)?\.md$/.test(p));
    const vorher = segmente.map((p) => [p, kennungen(a.wurzel, p), text(a.wurzel, p)]);
    expect(vorher.flatMap(([, ids]) => ids).length).toBeGreaterThan(0);
    const r = await wendeAn(a, lieferung());
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.daten).toBeNull();
    expect(segmente.map((p) => [p, kennungen(a.wurzel, p), text(a.wurzel, p)])).toEqual(vorher);
  });

  it('lässt bei gescheitertem zweiten Auftrag die Tabellen leer und die Marke stehen und wiederholt', async () => {
    const { a, daten, l, r } = await mitStehenderMarke();
    expect(r.daten).toEqual({ vorgang: r.vorgang, grund: 'probeAbbruch', lagen: [] });
    expect(r.tabellenAnlage.map((t) => [t.name, t.angelegt])).toEqual([
      ['Loans', 0],
      ['Personen', 0],
    ]);
    // Die Struktur steht ohne Datensätze.
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    expect(da(a.wurzel, 'Personen/Personen.md')).toBe(true);
    expect(text(a.wurzel, 'Personen/Ada.md')).not.toContain('db-record');
    expect(await daten.offeneDaten(a.wurzel)).toEqual([
      {
        vorgang: r.vorgang,
        paket: { name: 'Library', kennung: KENNUNG, stand: 4 },
        zeitpunkt: ZEITPUNKT,
        tabellen: TABELLEN_DER_MARKE,
        laeuft: false,
        unlesbar: false,
      },
    ]);

    const nach = await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: r.vorgang, lieferung: l });
    expect(nach).toEqual({
      ok: true,
      tabellen: TABELLEN_DER_MARKE.map((t) => ({ ...t, angelegt: t.datensaetze })),
    });
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001']);
    expect(text(a.wurzel, 'Personen/Alan.md')).toContain('db-record: r-00002');
    expect(await daten.offeneDaten(a.wurzel)).toEqual([]);
  });

  it('lässt die Tabellen leer, wenn der Empfänger in ihnen nichts anlegen darf', async () => {
    // Die Rechte des Schema-Auftrags sind frei (Definieren), die der
    // Schreib-Schnittstelle folgen der Vorgabe-Rolle ohne Anlegen.
    const a = await eingelesen({ rollen: true });
    const daten = datenSchritt(a);
    const r = await wendeAn(a, lieferung(), { daten });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.daten).toMatchObject({ vorgang: r.vorgang, grund: 'auftragPruefBefund' });
    expect(r.daten.lagen.map((x) => x.naht.code)).toEqual([
      'regelNichtErlaubt',
      'regelNichtErlaubt',
      'regelNichtErlaubt',
    ]);
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    expect((await daten.offeneDaten(a.wurzel)).map((m) => m.vorgang)).toEqual([r.vorgang]);
  });

  it('weist das Wiederholen über einer Tabelle mit Datensätzen ab', async () => {
    const { a, daten, l, r } = await mitStehenderMarke();
    // Inzwischen legt jemand die Personen selbst an; «Loans» bleibt leer.
    const personen = await datensaetzeDerLieferung(
      l,
      [{ name: 'Personen', pfad: 'Personen/Personen.md' }],
      a.wurzel,
    );
    const selbst = await a.schreibSchnittstelle.fuehreAuftragAus(a.wurzel, {
      anweisungen: personen.anweisungen,
    });
    expect(selbst.ok, JSON.stringify(selbst)).toBe(true);
    const ada = text(a.wurzel, 'Personen/Ada.md');
    expect(ada).toContain('db-record: r-00001');
    const nach = await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: r.vorgang, lieferung: l });
    expect(nach).toMatchObject({
      ok: false,
      code: AKTUALISIEREN_CODES.datenTabelleNichtLeer,
      tabelle: 'Personen',
    });
    // Nichts ist geschrieben, die Marke steht.
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    expect(text(a.wurzel, 'Personen/Ada.md')).toBe(ada);
    expect((await daten.offeneDaten(a.wurzel)).length).toBe(1);
  });

  it('weist das Wiederholen mit einer anderen Fassung ab', async () => {
    const { a, daten, r } = await mitStehenderMarke();
    const andere = lieferung({ angaben: { revision: 5 } });
    const nach = await daten.trageDatenNach({
      wurzel: a.wurzel,
      vorgang: r.vorgang,
      lieferung: andere,
    });
    expect(nach).toMatchObject({ ok: false, code: AKTUALISIEREN_CODES.datenAnderesPaket });
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    expect((await daten.offeneDaten(a.wurzel)).length).toBe(1);
  });

  it('weist das Wiederholen ab, wenn die Lieferung eine Tabelle an einem anderen Pfad trägt als die Marke', async () => {
    const { a, daten, l, r } = await mitStehenderMarke();
    // Die Leere ist allein am Pfad der Marke geprüft; dorthin und nirgends sonst
    // gehen die Datensätze.
    const [offen] = await neueDatenMarken().alle(a.wurzel);
    const marke = JSON.parse(fs.readFileSync(offen.pfad, 'utf8'));
    marke.tabellen = marke.tabellen.map((t) =>
      t.name === 'Personen' ? { ...t, pfad: 'Archiv/Personen.md' } : t,
    );
    fs.writeFileSync(offen.pfad, JSON.stringify(marke));
    const nach = await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: r.vorgang, lieferung: l });
    expect(nach).toMatchObject({
      ok: false,
      code: AKTUALISIEREN_CODES.datenAnderesPaket,
      tabelle: 'Personen',
    });
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    expect((await daten.offeneDaten(a.wurzel)).length).toBe(1);
  });

  it('prüft beim Wiederholen den Inhalt der Lieferung wie beim Anwenden', async () => {
    const { a, daten, r } = await mitStehenderMarke();
    const doppelt = karte('r-00001', 'Grace', 'Arlington');
    const l = lieferung({ mehr: { 'Personen/Grace.md': doppelt } });
    l.tabellen.Personen.dateien.push({ pfad: 'Personen/Grace.md', text: doppelt });
    expect(
      await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: r.vorgang, lieferung: l }),
    ).toMatchObject({ ok: false, code: EINLESE_CODES.datenRegelwidrig });
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    expect((await daten.offeneDaten(a.wurzel)).length).toBe(1);
  });

  it('weist Handgriffe mit einer Vorgangs-Kennung ab, die keine positive ganze Zahl ist', async () => {
    const { a, daten, l, r } = await mitStehenderMarke();
    const unbekannt = { ok: false, code: EINLESE_CODES.markeUnbekannt };
    for (const vorgang of ['../../x', '1', 0, -1, 1.5, null]) {
      expect(await daten.trageDatenNach({ wurzel: a.wurzel, vorgang, lieferung: l })).toMatchObject(
        unbekannt,
      );
      expect(await daten.verwirfDaten({ wurzel: a.wurzel, vorgang })).toMatchObject(unbekannt);
    }
    // Eine Kennung mit Pfad-Teilen führte aus dem Sperr-Ordner hinaus: Eine dort
    // liegende Datei in der Form einer Marke würde sonst verworfen, also gelöscht.
    const hier = await neueDatenMarken().lies(a.wurzel, r.vorgang);
    const aussen = '/../../draussen';
    const draussen = path.join(path.dirname(hier.pfad), `aktualisieren-${aussen}.json`);
    expect(path.dirname(draussen)).toBe(path.resolve(a.wurzel));
    fs.writeFileSync(draussen, `${JSON.stringify({ ...hier.marke, vorgang: aussen }, null, 2)}\n`);
    expect(await daten.verwirfDaten({ wurzel: a.wurzel, vorgang: aussen })).toMatchObject(
      unbekannt,
    );
    expect(fs.existsSync(draussen)).toBe(true);
    expect((await daten.offeneDaten(a.wurzel)).length).toBe(1);
  });

  // 3E-000269 (Review): Eine Marke mit einem Tabellen-Pfad, der aus dem Bereich
  // hinausführt, ist unbrauchbar; kein Handgriff schreibt oder löscht danach.
  it('weist eine Marke ab, deren Tabellen-Pfad aus dem Bereich hinausführt', async () => {
    const { a, daten, l, r } = await mitStehenderMarke();
    const aussen = tempOrdner('em4me-aussen-');
    const draussen = path.join(aussen, 'Loans.md');
    fs.copyFileSync(path.join(a.wurzel, 'Loans.md'), draussen);
    const vorher = fs.readFileSync(draussen, 'utf8');
    const zuAussen = path.relative(a.wurzel, aussen).split(path.sep).join('/');
    expect(zuAussen.startsWith('..')).toBe(true);
    const hier = await neueDatenMarken().lies(a.wurzel, r.vorgang);
    const tabellen = hier.marke.tabellen.map((t) =>
      t.name === 'Loans' ? { ...t, pfad: `${zuAussen}/Loans.md` } : t,
    );
    fs.writeFileSync(hier.pfad, `${JSON.stringify({ ...hier.marke, tabellen }, null, 2)}\n`);
    expect(await neueDatenMarken().lies(a.wurzel, r.vorgang)).toBeNull();
    const unbekannt = { ok: false, code: EINLESE_CODES.markeUnbekannt };
    expect(
      await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: r.vorgang, lieferung: l }),
    ).toMatchObject(unbekannt);
    expect(await daten.verwirfDaten({ wurzel: a.wurzel, vorgang: r.vorgang })).toMatchObject(
      unbekannt,
    );
    expect(fs.readFileSync(draussen, 'utf8')).toBe(vorher);
    expect(fs.existsSync(hier.pfad)).toBe(true);
    expect(await daten.offeneDaten(a.wurzel)).toMatchObject([
      { vorgang: r.vorgang, unlesbar: true },
    ]);
  });

  it('verwirft die Marke, und die Tabellen bleiben leer', async () => {
    const { a, daten, l, r } = await mitStehenderMarke();
    expect(await daten.verwirfDaten({ wurzel: a.wurzel, vorgang: r.vorgang })).toEqual({
      ok: true,
    });
    expect(await daten.offeneDaten(a.wurzel)).toEqual([]);
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    expect(
      await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: r.vorgang, lieferung: l }),
    ).toMatchObject({ ok: false, code: EINLESE_CODES.markeUnbekannt });
  });

  it('weist ohne Datenschritt neue Tabellen mit Datensätzen ab und schreibt nichts', async () => {
    const a = await eingelesen();
    // Pfade samt Inhalt, damit auch ein geänderter Zähler auffällt.
    const inhalt = () =>
      bestand(a.wurzel).map((p) => [p, p.endsWith('/') ? null : text(a.wurzel, p)]);
    const vorher = inhalt();
    const r = await wendeAn(a, lieferung(), { daten: null });
    expect(r).toMatchObject({ ok: false, code: AKTUALISIEREN_CODES.ohneDatenSchritt });
    expect(inhalt()).toEqual(vorher);
  });

  it('lässt die Marke stehen, wenn die Klammer nach ihrer Marke scheitert', async () => {
    // Die echte Klammer schreibt alles, meldet aber «teilweise geschrieben»: der
    // Stand, den der Wiederanlauf nach einem Fehler hinter der Marke herstellt.
    const teilweise = (k) => ({
      ...k,
      fuehreAuftragDurch: async (p) => {
        const r = await k.fuehreAuftragDurch(p);
        const lage = { code: LAGEN.teilweiseGeschrieben };
        return r.ok ? { ok: false, code: lage.code, lagen: [lage] } : r;
      },
    });
    const a = await eingelesen();
    const daten = datenSchritt(a);
    const l = lieferung();
    const r = await wendeAn(a, l, { daten, klammerHuelle: teilweise });
    expect(r).toMatchObject({
      ok: false,
      code: LAGEN.teilweiseGeschrieben,
      daten: { grund: LAGEN.teilweiseGeschrieben },
    });
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    const { vorgang } = r.daten;
    expect((await daten.offeneDaten(a.wurzel)).map((m) => [m.vorgang, m.laeuft])).toEqual([
      [vorgang, false],
    ]);
    const nach = await daten.trageDatenNach({ wurzel: a.wurzel, vorgang, lieferung: l });
    expect(nach.ok, JSON.stringify(nach)).toBe(true);
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001']);
  });

  it('weist die Handgriffe an einer laufenden Marke ab', async () => {
    const a = await eingelesen();
    const marken = neueDatenMarken();
    const daten = datenSchritt(a, { schnittstelle: scheitertErst(1), marken });
    const l = lieferung();
    const r = await wendeAn(a, l, { daten });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    marken.beginne(r.vorgang);
    try {
      const laeuft = { ok: false, code: EINLESE_CODES.einlesenLaeuft };
      expect(
        await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: r.vorgang, lieferung: l }),
      ).toMatchObject(laeuft);
      expect(await daten.verwirfDaten({ wurzel: a.wurzel, vorgang: r.vorgang })).toMatchObject(
        laeuft,
      );
    } finally {
      marken.beende(r.vorgang);
    }
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual([]);
    expect((await daten.offeneDaten(a.wurzel)).length).toBe(1);
  });

  // Ein anderer Rechner, dessen Marken-Zugang denselben Bereich sieht.
  const dortMarken = () =>
    erzeugeMarken({
      ...KONFIG,
      herkunft: () => ({ ...HERKUNFT, rechner: 'SC-099' }),
      art: ARTEN.aktualisieren,
    });

  it('beansprucht die Marke: ein anderer Rechner schreibt während des Handgriffs nicht zugleich', async () => {
    const a = await eingelesen();
    const marken = neueDatenMarken();
    const dort = datenSchritt(a, { marken: dortMarken() });
    const l = lieferung();
    let r = null;
    let zugleich = null;
    const daten = datenSchritt(a, {
      marken,
      schnittstelle: (echt) => {
        let erster = true;
        return {
          ...echt,
          fuehreAuftragAus: async (...argumente) => {
            if (erster) {
              erster = false;
              return { ok: false, code: 'probeAbbruch', lagen: [] };
            }
            zugleich = await dort.trageDatenNach({
              wurzel: a.wurzel,
              vorgang: r.vorgang,
              lieferung: l,
            });
            return echt.fuehreAuftragAus(...argumente);
          },
        };
      },
    });
    r = await wendeAn(a, l, { daten });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    // Die Marke ist alt, wie nach einer Aktualisierung vom Vortag.
    const [offen] = await marken.alle(a.wurzel);
    const alt = new Date(Date.now() - 5 * 60 * 60 * 1000);
    fs.utimesSync(offen.pfad, alt, alt);
    expect(
      await daten.trageDatenNach({ wurzel: a.wurzel, vorgang: r.vorgang, lieferung: l }),
    ).toMatchObject({ ok: true });
    expect(zugleich).toMatchObject({ ok: false, code: EINLESE_CODES.einlesenLaeuft });
    expect(kennungen(a.wurzel, 'Loans.md')).toEqual(['r-00001']);
  });

  it('ein Anspruch gegen einen überholten Stand scheitert, einer im selben Prozess an der Menge', async () => {
    const a = await eingelesen();
    const marken = neueDatenMarken();
    const daten = datenSchritt(a, { schnittstelle: scheitertErst(1), marken });
    const r = await wendeAn(a, lieferung(), { daten });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const dort = dortMarken();
    const dortGelesen = await dort.lies(a.wurzel, r.vorgang);
    const hier = await marken.lies(a.wurzel, r.vorgang);
    const beansprucht = await marken.beanspruche(hier);
    expect(beansprucht).toMatchObject({ ok: true, marke: { halter: { rechner: 'SC-026' } } });
    expect(await marken.beanspruche(beansprucht)).toMatchObject({ ok: false });
    expect(await dort.beanspruche(dortGelesen)).toMatchObject({ ok: false });
    marken.beende(r.vorgang);
    expect(await marken.laeuft(await marken.lies(a.wurzel, r.vorgang))).toBe(false);
  });

  it('ein Anspruch auf eine inzwischen entfernte Marke meldet sie als fort und legt sie nicht neu an', async () => {
    const a = await eingelesen();
    const marken = neueDatenMarken();
    const daten = datenSchritt(a, { schnittstelle: scheitertErst(1), marken });
    const r = await wendeAn(a, lieferung(), { daten });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const hier = await marken.lies(a.wurzel, r.vorgang);
    fs.rmSync(hier.pfad);
    expect(await marken.beanspruche(hier)).toMatchObject({ ok: false, art: 'fort' });
    expect(fs.existsSync(hier.pfad)).toBe(false);
    expect(await daten.offeneDaten(a.wurzel)).toEqual([]);
  });

  // W23 der Tafel der Schreibwege (Konzept «Schreib-Reihenfolge je Datei»,
  // Kapitel 4): Ein fremdes Schreiben zwischen dem Lesen der Marke und ihrem
  // Ersetzen geht nicht verloren. Das Fortschreiben hält dabei den Platz der
  // Marke in der Reihe und reicht den gelesenen Stand als erwarteten Stand an
  // den Baustein. Zweitblick vom 2026-12-10 (Runde 4 im Review-Protokoll des
  // Vorhabens): Der Fall schiebt das fremde Schreiben im
  // gehaltenen Platz ein, wie der Fall zu W22 in paket-ausgeben-kanal.test.js;
  // ohne `inDerReihe` oder ohne `erwartet` wird er rot.
  it('schreibt die Marke nicht fort, wenn sie im gehaltenen Platz von anderer Seite geändert wird', async () => {
    const a = await eingelesen();
    // Dieselbe Instanz des Bausteins, die das Programm bezieht: Der Platz der
    // Reihe hängt an der Modul-Instanz.
    const reihe = createRequire(import.meta.url)('../../src/main/documents/schreib-reihe.js');
    let fremd = null;
    const gesehen = [];
    const ersetzen = async (pfad, inhalt, optionen) => {
      if (fremd === null) return reihe.ersetzeVerglichen(pfad, inhalt, optionen);
      // Der Aufrufer hält den Platz der Marke: Ein zweites Nehmen wirft sofort.
      const gehalten = await reihe.inDerReihe(pfad, () => false).catch(() => true);
      gesehen.push({ gehalten, optionen });
      fs.writeFileSync(pfad, fremd);
      return reihe.ersetzeVerglichen(pfad, inhalt, optionen);
    };
    const marken = neueDatenMarken({ ersetzen });
    const daten = datenSchritt(a, { schnittstelle: scheitertErst(1), marken });
    const r = await wendeAn(a, lieferung(), { daten });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const hier = await marken.lies(a.wurzel, r.vorgang);
    fremd = `${JSON.stringify({ ...hier.marke, vonAndererSeite: true }, null, 2)}\n`;
    const antwort = await marken.schreibeFort(hier, { phase: hier.marke.phase });
    expect(gesehen).toEqual([{ gehalten: true, optionen: { erwartet: hier.text } }]);
    expect(antwort).toEqual({ ok: false, grund: 'conflict' });
    expect(fs.readFileSync(hier.pfad, 'utf8')).toBe(fremd);
  });

  it('meldet einen gescheiterten Anspruch nach seiner Art, einen Schreibfehler mit Grund', () => {
    expect(anspruchAbgewiesen({ ok: false, art: 'fort', grund: 'ENOENT' })).toEqual({
      ok: false,
      code: EINLESE_CODES.markeUnbekannt,
    });
    expect(anspruchAbgewiesen({ ok: false, art: 'laeuft', grund: 'conflict' })).toEqual({
      ok: false,
      code: EINLESE_CODES.einlesenLaeuft,
    });
    expect(anspruchAbgewiesen({ ok: false, art: 'fehler', grund: 'EACCES' })).toEqual({
      ok: false,
      code: EINLESE_CODES.markeFehlgeschlagen,
      grund: 'EACCES',
    });
  });

  // 3E-000269 (Review): Jeder Pfad aus einer Marke oder einer Merk-Datei geht
  // über `absolut`; ein Pfad aus dem Bereich hinaus und die Wurzel selbst werfen.
  it('löst nur Pfade innerhalb des Bereichs auf', () => {
    const wurzel = path.resolve('bereich');
    expect(absolut(wurzel, 'Personen/Ada.md')).toBe(path.join(wurzel, 'Personen', 'Ada.md'));
    for (const relativ of ['../draussen.md', 'Personen/../../draussen.md', '.', '']) {
      expect(() => absolut(wurzel, relativ), relativ).toThrow(
        expect.objectContaining({ code: PFAD_AUSSERHALB }),
      );
    }
  });
});
