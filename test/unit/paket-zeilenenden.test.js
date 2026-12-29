// 4T-003506: Ein Datenbank-Paket, dessen Tabellen-Dateien Windows-Zeilenenden
// tragen, liefert dieselben Werte wie dasselbe Paket mit einfachen Zeilenenden,
// beim Einlesen und bei den neuen Tabellen einer Aktualisierung. Verglichen wird
// stets mit der Fassung mit einfachen Zeilenenden, nie mit festen Texten.
// 4T-003498: dazu Folge-Dateien mit Byte-Order-Mark und ohne Datensatz.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';

import { datensaetzeDerLieferung } from '../../src/main/database/paket-aktualisieren-neue-tabellen.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import {
  raeumeEinlesenAuf,
  aufbau,
  liesEin,
  da,
  datei,
  BILD,
  paket,
  paketDateien,
  text,
  ANGABEN,
  enc,
  sha,
} from './paket-einlesen-aufbau.js';

afterEach(raeumeEinlesenAuf);

const windows = (inhalt) => inhalt.replace(/\n/g, '\r\n');
const TABELLEN = ['Library.md', 'Library•part-00002.md', 'Loans.md', 'Personen/Personen.md'];
const KARTEN = ['Personen/Ada.md', 'Personen/Alan.md'];

// Die Bibliothek mit einem mehrzeiligen Titel und einem Datensatz ohne Seitenzahl.
function dateien() {
  const alle = paketDateien();
  alle['Library.md'] = alle['Library.md']
    .replace('| Dune', '| Dune\nzweite Zeile\n\nvierte Zeile')
    .replace('| 224', '|');
  return alle;
}

const umgesetzt = (pfade, um) => {
  const alle = dateien();
  return Object.fromEntries(pfade.map((pfad) => [pfad, um(alle[pfad])]));
};

async function eingelesen(um) {
  const pfade = [...TABELLEN, ...KARTEN];
  const a = await aufbau();
  const bericht = await liesEin(a, await paket(umgesetzt(pfade, um)));
  expect(bericht.ok, JSON.stringify(bericht)).toBe(true);
  return Object.fromEntries(
    ['Library.md', 'Loans.md', ...KARTEN].map((pfad) => [pfad, text(a.wurzel, pfad)]),
  );
}

// Die Anweisungen, mit denen die Aktualisierung die genannten Tabellen anlegt.
async function anweisungen(um) {
  const alle = { ...dateien(), ...umgesetzt([...TABELLEN, ...KARTEN], um) };
  const eintrag = (storage, pfade) => ({
    storage,
    behaelter: extractFrontmatter(alle[pfade[0]]).data['db-table'],
    dateien: pfade.map((pfad) => ({ pfad, text: alle[pfad] })),
  });
  const files = Object.entries(alle)
    .filter(([, inhalt]) => typeof inhalt === 'string')
    .map(([pfad, inhalt]) => ({ path: pfad, sha256: sha(enc(inhalt)) }));
  const a = await aufbau();
  const ergebnis = await datensaetzeDerLieferung(
    {
      beschreibung: { ...ANGABEN, revision: 4, files },
      tabellen: {
        Library: eintrag('table', ['Library.md', 'Library•part-00002.md', 'Library.mddl']),
        Loans: eintrag('table', ['Loans.md']),
        Personen: eintrag('cards', ['Personen/Personen.md', ...KARTEN]),
      },
    },
    [
      { name: 'Library', pfad: 'Library.md' },
      { name: 'Loans', pfad: 'Loans.md' },
      { name: 'Personen', pfad: 'Personen/Personen.md' },
    ],
    a.wurzel,
  );
  expect(ergebnis.ok, JSON.stringify(ergebnis)).toBe(true);
  return ergebnis.anweisungen;
}

// Je Textdatei des Pakets, was der Bereich danach trägt; das Bild als Bytes.
async function ganzesPaket(um) {
  const alle = dateien();
  const texte = Object.keys(alle).filter((pfad) => typeof alle[pfad] === 'string');
  const a = await aufbau();
  const bericht = await liesEin(a, await paket(umgesetzt(texte, um)));
  expect(bericht.ok, JSON.stringify(bericht)).toBe(true);
  const stehen = texte.filter((pfad) => da(a.wurzel, pfad));
  return {
    texte: Object.fromEntries(stehen.map((pfad) => [pfad, text(a.wurzel, pfad)])),
    bild: fs.readFileSync(datei(a.wurzel, 'Bilder/cover.png')),
  };
}

describe('Folge-Dateien im Paket (4T-003498)', () => {
  const FOLGE = 'Library•part-00002.md';
  const einlesen = async (um) => {
    const a = await aufbau();
    const bericht = await liesEin(a, await paket({ [FOLGE]: um(paketDateien()[FOLGE]) }));
    expect(bericht.ok, JSON.stringify(bericht)).toBe(true);
    return a.wurzel;
  };

  it('mit Byte-Order-Mark: ihre Datensätze kommen an', async () => {
    const wurzel = await einlesen((t) => String.fromCharCode(0xfeff) + t);
    expect(text(wurzel, 'Library.md')).toBe(text(await einlesen((t) => t), 'Library.md'));
  });

  it('ohne Datensatz: sie bleibt nicht neben der Tabelle liegen', async () => {
    const wurzel = await einlesen((t) => t.slice(0, t.indexOf('\n---\n') + 5));
    expect(da(wurzel, FOLGE)).toBe(false);
    expect(text(wurzel, 'Library.md').match(/id="r-\d+"/g)).toHaveLength(2);
  });
});

describe('Paket mit Windows-Zeilenenden (4T-003506)', () => {
  it('Einlesen: Tabellen und Karteikarten stehen wie aus dem Paket mit einfachen Zeilenenden', async () => {
    const danach = await eingelesen(windows);
    // Die Dateien behalten die Zeilenenden des Pakets, durchgehend.
    for (const inhalt of Object.values(danach)) expect(inhalt).not.toMatch(/[^\r]\n|\r\r/);
    const ohneWagen = Object.fromEntries(
      Object.entries(danach).map(([pfad, inhalt]) => [pfad, inhalt.replace(/\r\n/g, '\n')]),
    );
    expect(ohneWagen).toEqual(await eingelesen((t) => t));
  });

  it('Einlesen: auch Steckbrief, Belege, Maske und Dokument mit Windows-Zeilenenden', async () => {
    const mit = await ganzesPaket(windows);
    const ohne = await ganzesPaket((t) => t);
    const einfach = (texte) =>
      Object.fromEntries(Object.entries(texte).map(([p, t]) => [p, t.replace(/\r\n/g, '\n')]));
    expect(Object.keys(mit.texte)).toContain('Library.mddl');
    expect(einfach(mit.texte)).toEqual(ohne.texte);
    // Was das Einlesen nicht bearbeitet, bleibt Byte für Byte.
    const quelle = paketDateien();
    for (const pfad of ['Library Form.md', 'Notizen/Idee.md'])
      expect(mit.texte[pfad]).toBe(windows(quelle[pfad]));
    expect(mit.bild.equals(Buffer.from(BILD))).toBe(true);
  });

  it('Abgenommen wird genau ein Wagenrücklauf je Zeilenende, vor U+2028 keiner', async () => {
    const zeichen = String.fromCharCode(0x2028);
    const mit = (wert) => (t) => windows(t).replace('| Solaris', () => `| ${wert}`);
    const titel = async (wert) => (await anweisungen(mit(wert)))[0].werte.title;
    expect(await titel('Solaris')).toBe('Solaris');
    expect(await titel('Solaris\r')).toBe('Solaris\r');
    expect(await titel(`Sol\r${zeichen}aris`)).toBe(`Sol\r${zeichen}aris`);
  });

  it('Aktualisieren: die Werte neuer Tabellen sind dieselben', async () => {
    expect(await anweisungen(windows)).toEqual(await anweisungen((t) => t));
  });

  it('Aktualisieren: kein Wert trägt einen Wagenrücklauf, ein mehrzeiliger bleibt mehrzeilig', async () => {
    const alle = await anweisungen(windows);
    expect(alle.map((x) => x.id)).toEqual([
      ...['r-00001', 'r-00002', 'r-00003'],
      'r-00001',
      ...['r-00001', 'r-00002'],
    ]);
    expect(JSON.stringify(alle)).not.toContain('\\r');
    expect(alle[1].werte.title).toBe('Dune\nzweite Zeile\n\nvierte Zeile');
    expect(alle[0].werte.pages).toBe('');
  });

  it('Wächter: ein Paket mit gemischten Zeilenenden liest sich ebenso', async () => {
    const gemischt = (t) => {
      let nr = 0;
      return t.replace(/\n/g, () => (nr++ % 2 === 0 ? '\r\n' : '\n'));
    };
    expect(await anweisungen(gemischt)).toEqual(await anweisungen((t) => t));
  });
});
