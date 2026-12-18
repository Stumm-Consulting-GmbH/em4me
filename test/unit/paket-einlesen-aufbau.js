// 4T-002771 (Epic 3E-000269): der gemeinsame Aufbau der Prüfdateien des
// Einlesens eines Pakets, für den Ablauf (`paket-einlesen.test.js`) und den
// Kanal (`paket-einlesen-kanal.test.js`).
//
// Ein Bereich in einem temporären Ordner samt Einlesen an einer echten
// Schreib-Schnittstelle mit echter Sperr-Verwaltung, Klammer und Papierkorb;
// dazu Pakete der Bibliothek und Hilfen zum Lesen des Bereichs. Der Index ist
// eine Naht mit derselben Sicht, die der Index bilden würde, und einem
// Nachtragen, das sie sofort fortschreibt. Die Prüfdatei ruft
// `raeumeEinlesenAuf` nach jedem Fall.
import { expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';

import { erzeugeEinlesen } from '../../src/main/database/paket-einlesen.js';
import { erzeugeMarken } from '../../src/main/database/paket-einlesen-marke.js';
import { schreibePaketDatei } from '../../src/main/paket/paket-datei.js';
import { kopfDateiOhneDaten } from '../../src/shared/database/paket-tabelle-ohne-daten.js';
import { paketEndungen } from '../../src/shared/database/paket-positivliste.js';
import { BESCHREIBUNG_NAME } from '../../src/shared/paket/paket-beschreibung.js';
import { erstelleZip } from '../../src/shared/archive/zip-writer.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugePruefNaht } from '../../src/main/database/record-regeln.js';
import {
  berechtigungRegel,
  erzeugeRechteFuer,
} from '../../src/main/database/record-regel-berechtigung.js';
import { verweisRegel } from '../../src/main/database/record-regel-verweis.js';
import { schluesselRegel } from '../../src/main/database/record-regel-schluessel.js';
import { pruefregelnRegel } from '../../src/main/database/record-regel-pruefregeln.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeWiederanlauf } from '../../src/main/database/intent-recovery.js';
import { verschiebeInPapierkorb } from '../../src/main/documents/papierkorb.js';
import { baueBeleg, anfuegeText } from '../../src/shared/database/change-record.js';
import { datensatzRumpf } from '../../src/shared/database/record-segment.js';
import { parseRecordBlock } from '../../src/shared/database/record-block.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import { datenbankMarken } from '../../src/shared/database/behaelter.js';

import {
  raeumeAuf,
  bereich,
  lege,
  sichtVon,
  BILD,
  LIBRARY_KOPF,
  LIBRARY_SEGMENT,
  LOANS,
  PERSONEN_KOPF,
} from './paket-bereich-helfer.js';

export { lege, BILD, LIBRARY_KOPF };

let verwaltungen = [];
let ordner = [];

export async function raeumeEinlesenAuf() {
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  for (const dir of ordner) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  ordner = [];
  raeumeAuf();
}

export const ZEITPUNKT = '2026-11-22T09:00:00Z';
export const HERKUNFT = { benutzer: 'empfaenger', rechner: 'SC-026' };
export const KONFIG = { leseKonfig: async () => undefined };
export const ENDUNGEN = [...paketEndungen({ belegeReisenMit: true })];
export const KENNUNG = '3f0c2a6e-5d1b-4c58-9a57-0d6f4b2c9e11';
export const ANDERE = '7a1d3c4e-2b5f-4a6d-8e9f-0a1b2c3d4e5f';
export const enc = (t) => new TextEncoder().encode(t);
export const sha = (daten) => createHash('sha256').update(daten).digest('hex');

export function tempOrdner(praefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), praefix));
  ordner.push(dir);
  return dir;
}

/** Der Steckbrief des Pakets: Rollen, Vorgabe-Rolle ohne Anlegen, keine Zuordnung. */
export function steckbrief({ rollen = true, kennung = KENNUNG } = {}) {
  return [
    '---',
    'db-database:',
    '  name: Library',
    '  schemaVersion: "1.0"',
    ...(rollen
      ? ['  roles:', '    librarian: all', '    assistant:', '      Library: [update]']
      : []),
    ...(rollen ? ['  defaultRole: assistant'] : []),
    '  package:',
    `    id: ${kennung}`,
    '    revision: 3',
    '---',
    '',
    '# Library Database',
    '',
  ].join('\n');
}

export const karte = (id, name, ort) =>
  ['---', `db-record: ${id}`, `name: ${name}`, `ort: ${ort}`, '---', '', `# ${name}`, ''].join(
    '\n',
  );

// Die mitgebrachten Belege der Tabelle Library mit der Vorgangs-Kennung 41.
export const BELEGE = anfuegeText(
  baueBeleg({
    art: 'create',
    id: 'r-00001',
    zeitpunkt: '2026-11-20T10:00:00Z',
    vorgang: 41,
    felder: [{ name: 'title', neu: 'Solaris' }],
    herkunft: { benutzer: 'anna' },
  }),
);

/** Die Dateien des Pakets der Bibliothek, nach Pfad. */
export function paketDateien(ueber = {}) {
  return {
    'Library Database.md': steckbrief(),
    'Library.md': LIBRARY_KOPF,
    'Library•part-00002.md': LIBRARY_SEGMENT,
    'Library.mddl': BELEGE,
    'Loans.md': LOANS,
    'Personen/Personen.md': PERSONEN_KOPF,
    'Personen/Ada.md': karte('r-00001', 'Ada', 'London'),
    'Personen/Alan.md': karte('r-00002', 'Alan', 'Wilmslow'),
    'Library Form.md': ['---', 'db-form:', '  table: Library', '---', ''].join('\n'),
    'Notizen/Idee.md': '# Idee\n\nMitgegeben.\n',
    'Bilder/cover.png': BILD,
    ...ueber,
  };
}

export const ANGABEN = {
  id: KENNUNG,
  revision: 3,
  name: 'Library',
  version: '1.0',
  created: '2026-11-21T15:00:00Z',
  program: { name: 'EM4me', version: '1.160.0' },
  data: { tables: ['Library', 'Loans', 'Personen'] },
  changeRecords: 'full',
};

/** Schreibt ein Paket außerhalb des Bereichs; `null` als Wert lässt die Datei weg. */
export async function paket(ueber = {}, angaben = {}) {
  const dateien = Object.entries(paketDateien(ueber))
    .filter(([, inhalt]) => inhalt !== null)
    .map(([pfad, inhalt]) => ({
      pfad,
      daten: typeof inhalt === 'string' ? enc(inhalt) : inhalt,
    }));
  const ziel = path.join(tempOrdner('em4me-paket-datei-'), 'Library.em4db');
  const geschrieben = await schreibePaketDatei(
    ziel,
    { angaben: { ...ANGABEN, ...angaben }, dateien },
    { erlaubteEndungen: ENDUNGEN },
  );
  expect(geschrieben.ok).toBe(true);
  return ziel;
}

/** Das Paket der Bibliothek ohne Daten und ohne Belege: Tabellen nur mit Definition. */
export function paketOhneDaten() {
  const leer = (text) => {
    const r = kopfDateiOhneDaten(text);
    expect(r.ok).toBe(true);
    return r.text;
  };
  return paket(
    {
      'Library.md': leer(LIBRARY_KOPF),
      'Library•part-00002.md': null,
      'Library.mddl': null,
      'Loans.md': leer(LOANS),
      'Personen/Personen.md': leer(PERSONEN_KOPF),
      'Personen/Ada.md': null,
      'Personen/Alan.md': null,
    },
    { data: { tables: [] }, changeRecords: 'none' },
  );
}

/** Ein Paket von Hand, für Inhalte, die das Schreiben nicht erzeugt. */
export function fremdesPaket(eintraege, angaben = {}) {
  const dateien = eintraege.map(([name, inhalt]) => ({ name, daten: enc(inhalt) }));
  const beschreibung = JSON.stringify({
    format: 'em4me-database-package',
    formatVersion: 1,
    ...ANGABEN,
    ...angaben,
    files: dateien.map((d) => ({ path: d.name, sha256: sha(d.daten), size: d.daten.length })),
  });
  const ziel = path.join(tempOrdner('em4me-paket-fremd-'), 'Fremd.em4db');
  fs.writeFileSync(
    ziel,
    erstelleZip([{ name: BESCHREIBUNG_NAME, daten: enc(beschreibung) }, ...dateien], {
      deflate: deflateRawSync,
      zeitpunkt: new Date('2026-11-21T15:00:00Z'),
    }),
  );
  return ziel;
}

// Die Naht des Index: dieselbe Sicht wie der Index, sofort fortgeschrieben.
export function indexFuer() {
  const sicht = { files: new Map(), dbKindsPerFile: new Map() };
  const zustand = { bereit: true };
  const trage = (pfad) => {
    sicht.files.delete(pfad);
    sicht.dbKindsPerFile.delete(pfad);
    if (!fs.existsSync(pfad) || !/\.md$/i.test(pfad)) return;
    sicht.files.set(pfad, []);
    const marken = datenbankMarken(extractFrontmatter(fs.readFileSync(pfad, 'utf8')).data);
    if (marken.length > 0) sicht.dbKindsPerFile.set(pfad, marken);
  };
  return {
    zustand,
    tabellenSicht: () =>
      zustand.bereit ? { status: 'ready', sicht } : { status: 'indexing', sicht: null },
    trageNach: (_wurzel, pfade) => {
      if (!zustand.bereit) return false;
      for (const p of pfade) trage(p);
      return true;
    },
    async fuelle(wurzel) {
      const gelesen = await sichtVon(wurzel);
      for (const [k, v] of gelesen.files) sicht.files.set(k, v);
      for (const [k, v] of gelesen.dbKindsPerFile) sicht.dbKindsPerFile.set(k, v);
    },
  };
}

/**
 * Ein Bereich samt Einlesen an einer echten Schnittstelle.
 *
 * @param {{vorher?: (wurzel: string) => void, schnittstelle?: Function,
 *   klammer?: Function}} [optionen] `schnittstelle` und `klammer` umhüllen die
 *   echten, um einen Schritt scheitern zu lassen.
 */
export async function aufbau({ vorher, schnittstelle, klammer } = {}) {
  const wurzel = bereich();
  if (vorher) vorher(wurzel);
  const index = indexFuer();
  await index.fuelle(wurzel);
  const korb = tempOrdner('em4me-korb-');
  const papierkorb = (pfad) =>
    verschiebeInPapierkorb(pfad, {
      trashItem: async (ziel) =>
        fs.renameSync(ziel, path.join(korb, `${Date.now()}-${path.basename(ziel)}`)),
    });
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const echteKlammer = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG, papierkorb });
  const absichtsProtokoll = klammer
    ? { ...echteKlammer, fuehreAuftragDurch: klammer(echteKlammer) }
    : echteKlammer;
  const rechteFuer = erzeugeRechteFuer({ tabellenSicht: index.tabellenSicht, fsp: fs.promises });
  const echt = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll: echteKlammer,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => echteKlammer.laeuft(vorgang),
      herkunft: () => HERKUNFT,
      papierkorb,
    }),
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
    pruefNaht: erzeugePruefNaht({
      regeln: [berechtigungRegel, verweisRegel, schluesselRegel, pruefregelnRegel],
      tabellenSicht: index.tabellenSicht,
      rechteFuer,
      fsp: fs.promises,
    }),
    rechteFuer,
  });
  const schreibSchnittstelle = schnittstelle ? schnittstelle(echt, wurzel) : echt;
  const neueMarken = () => erzeugeMarken({ ...KONFIG, herkunft: () => HERKUNFT });
  const deps = {
    absichtsProtokoll,
    schreibSchnittstelle,
    sperrVerwaltung,
    tabellenSicht: index.tabellenSicht,
    trageNach: index.trageNach,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
  };
  const marken = neueMarken();
  const einlesen = erzeugeEinlesen({ ...deps, marken });
  // Ein zweiter Prozess mit eigener Menge laufender Vorgänge, wie nach einem Absturz.
  const anderer = () => erzeugeEinlesen({ ...deps, marken: neueMarken() });
  return { wurzel, index, einlesen, marken, anderer, korb, rechteFuer, schreibSchnittstelle };
}

// Vorschau und Anwenden in einem Zug.
export async function liesEin(a, paketPfad) {
  const plan = await a.einlesen.plane({ wurzel: a.wurzel, paketPfad });
  expect(plan.ok).toBe(true);
  return a.einlesen.wende({ wurzel: a.wurzel, paketPfad, signatur: plan.vorschau.signatur });
}

export const datei = (wurzel, relativ) => path.join(wurzel, ...relativ.split('/'));
export const text = (wurzel, relativ) => fs.readFileSync(datei(wurzel, relativ), 'utf8');
export const da = (wurzel, relativ) => fs.existsSync(datei(wurzel, relativ));

// Alle Dateien und Ordner eines Bereichs, relativ und sortiert.
export function bestand(wurzel) {
  const ergebnis = [];
  const gehe = (dir, vor) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = vor ? `${vor}/${e.name}` : e.name;
      ergebnis.push(e.isDirectory() ? `${rel}/` : rel);
      if (e.isDirectory()) gehe(path.join(dir, e.name), rel);
    }
  };
  gehe(wurzel, '');
  return ergebnis.sort();
}

// Die Kennungen der Datensätze einer Tabellen-Datei.
export function kennungen(wurzel, relativ) {
  const rumpf = datensatzRumpf(text(wurzel, relativ));
  return rumpf === null ? [] : parseRecordBlock(rumpf.rumpf, []).records.map((r) => r.id);
}
