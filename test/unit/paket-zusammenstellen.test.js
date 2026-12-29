// 4T-002769 (Epic 3E-000269, Entwurf A1, A3, A4; AK2 bis AK5): Prüffälle des
// Zusammenstellens am echten Dateisystem eines Bereichs mit beiden
// Ablage-Formen und allen Arten von Betriebs-Dateien.
//
// Die Sicht entsteht am echten Verzeichnis-Scan des Index
// (`paket-bereich-helfer.js`); der Dateizugriff trägt allein `readFile` und
// `stat`. Dass nichts geschrieben wird, prüft ein Fall am ganzen Baum Byte für
// Byte.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
  PAKET_ROLLEN,
  FEHLER_CODES,
  BELEG_VARIANTEN,
  sammleDatenbank,
  stellePaketZusammen,
} from '../../src/main/database/paket-zusammenstellen.js';
import { darfInsPaket } from '../../src/shared/database/paket-positivliste.js';
import { extractFrontmatter } from '../../src/shared/markdown/frontmatter.js';
import {
  ART_UPDATE,
  ART_DEFINITION,
  baueBeleg,
  anfuegeText,
  leseBelege,
} from '../../src/shared/database/change-record.js';
import {
  raeumeAuf,
  lege,
  bibliothek,
  sichtVon,
  NUR_LESEN,
  BILD,
  STECKBRIEF,
} from './paket-bereich-helfer.js';

afterEach(raeumeAuf);

async function zusammen(wurzel, wahl = {}) {
  return stellePaketZusammen({ fsp: NUR_LESEN, wurzel, sicht: await sichtVon(wurzel), ...wahl });
}

const pfade = (ergebnis) => ergebnis.dateien.map((d) => d.pfad);
const datei = (ergebnis, pfad) => ergebnis.dateien.find((d) => d.pfad === pfad);

// Alle Dateien des Baums mit ihren Bytes, für den Vergleich vorher und nachher.
function baum(wurzel) {
  const stand = new Map();
  const lauf = (ordner) => {
    for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
      const voll = path.join(ordner, e.name);
      if (e.isDirectory()) lauf(voll);
      else stand.set(path.relative(wurzel, voll), fs.readFileSync(voll).toString('base64'));
    }
  };
  lauf(wurzel);
  return stand;
}

describe('Paket zusammenstellen: die Vorgabe ohne Daten (4T-002769, AK2, AK4)', () => {
  it('stellt Steckbrief, Kopf-Dateien, Maske und Abfrage in fester Reihenfolge zusammen', async () => {
    const { wurzel } = bibliothek();
    const ergebnis = await zusammen(wurzel);
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.dateien.map((d) => [d.pfad, d.rolle])).toEqual([
      ['Library Database.md', PAKET_ROLLEN.steckbrief],
      ['Library.md', PAKET_ROLLEN.kopf],
      ['Loans.md', PAKET_ROLLEN.kopf],
      ['Personen/Personen.md', PAKET_ROLLEN.kopf],
      ['Library Form.md', PAKET_ROLLEN.maske],
      ['Bücherliste.md', PAKET_ROLLEN.abfrage],
    ]);
    expect(ergebnis.zaehlung).toEqual({
      tabellenMitDaten: 0,
      tabellenOhneDaten: 3,
      datensaetze: 0,
      weitereDokumente: 0,
      bilder: 0,
      belegDateien: 0,
    });
    expect(ergebnis.platzhalter).toBe(null);
  });

  it('gibt jede Tabelle ohne Daten mit Definition und ohne Block, Teil-Zeile und lastId', async () => {
    const { wurzel } = bibliothek();
    const ergebnis = await zusammen(wurzel);
    for (const pfad of ['Library.md', 'Loans.md', 'Personen/Personen.md']) {
      const { text } = datei(ergebnis, pfad);
      expect(text).not.toContain('perspective-records');
      expect(text).not.toContain('lastId');
      expect(text).not.toContain('doc-part');
      expect(extractFrontmatter(text).data['db-table'].fields.length).toBeGreaterThan(0);
    }
    // Weder Folge-Segment noch Karteikarten reisen mit.
    expect(pfade(ergebnis).some((p) => p.includes('part-'))).toBe(false);
    expect(pfade(ergebnis)).not.toContain('Personen/Ada.md');
    expect(pfade(ergebnis)).not.toContain('Personen/Alan.md');
  });
});

describe('Paket zusammenstellen: Positiv-Liste gegen alle Betriebs-Dateien (4T-002769, AK2)', () => {
  it('bietet als weitere Dokumente allein Markdown und Bilder ohne Marke an', async () => {
    const { wurzel } = bibliothek();
    const sicht = await sichtVon(wurzel);
    // Gegenprobe: Der Index zeigt die Betriebs-Dateien wirklich.
    const gezeigt = [
      ...sicht.files.keys(),
      ...[...sicht.assetNameMap.values()].flatMap((s) => [...s]),
    ]
      .map((p) => path.relative(wurzel, p).split(path.sep).join('/'))
      .sort();
    for (const betrieb of [
      'Area_Database.mdda',
      'Area_Settings.mdda',
      'Library.mddb',
      'Library.mdd',
      'Library.mddl',
      '.Library.md.tmp-1234',
      '.versteckt.md',
    ])
      expect(gezeigt).toContain(betrieb);
    const db = await sammleDatenbank({ fsp: NUR_LESEN, wurzel, sicht });
    expect(db.ok).toBe(true);
    expect(db.weitere.map((w) => [w.relativ, w.rolle])).toEqual([
      ['Bilder/cover.png', PAKET_ROLLEN.bild],
      ['Notizen/Idee.md', PAKET_ROLLEN.dokument],
    ]);
  });

  it('enthält auch mit allen Daten und allen weiteren Dokumenten keine Betriebs-Datei', async () => {
    const { wurzel } = bibliothek();
    const ergebnis = await zusammen(wurzel, {
      tabellenMitDaten: ['Library.md', 'Loans.md', 'Personen/Personen.md'],
      weitere: ['Notizen/Idee.md', 'Bilder/cover.png'],
    });
    expect(ergebnis.ok).toBe(true);
    for (const pfad of pfade(ergebnis)) {
      expect(darfInsPaket(pfad)).toBe(true);
      expect(pfad).not.toMatch(/(^|\/)\.|\.mdd[abl]?$|area-locks|Area_/);
    }
    expect(pfade(ergebnis).filter((p) => p.endsWith('Steckbrief.md'))).toEqual([]);
  });
});

describe('Paket zusammenstellen: Daten je Tabelle (4T-002769, AK4)', () => {
  it('gibt eine Tabelle mit Daten mit allen Dateien unverändert, in beiden Ablage-Formen', async () => {
    const { wurzel, pfade: p } = bibliothek();
    const ergebnis = await zusammen(wurzel, {
      tabellenMitDaten: ['Library.md', 'Personen/Personen.md'],
    });
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.dateien.map((d) => [d.pfad, d.rolle])).toEqual([
      ['Library Database.md', PAKET_ROLLEN.steckbrief],
      ['Library.md', PAKET_ROLLEN.kopf],
      ['Library•part-00002.md', PAKET_ROLLEN.segment],
      ['Loans.md', PAKET_ROLLEN.kopf],
      ['Personen/Personen.md', PAKET_ROLLEN.kopf],
      ['Personen/Ada.md', PAKET_ROLLEN.karteikarte],
      ['Personen/Alan.md', PAKET_ROLLEN.karteikarte],
      ['Library Form.md', PAKET_ROLLEN.maske],
      ['Bücherliste.md', PAKET_ROLLEN.abfrage],
    ]);
    for (const [pfad, absolut] of [
      ['Library.md', p.library],
      ['Library•part-00002.md', p.segment],
      ['Personen/Personen.md', p.personen],
      ['Personen/Ada.md', p.ada],
    ])
      expect(datei(ergebnis, pfad).text).toBe(fs.readFileSync(absolut, 'utf8'));
    expect(datei(ergebnis, 'Library.md').text).toContain('lastId: 3');
    // Loans ohne Haken reist ohne Daten.
    expect(datei(ergebnis, 'Loans.md').text).not.toContain('perspective-records');
    expect(ergebnis.zaehlung).toMatchObject({
      tabellenMitDaten: 2,
      tabellenOhneDaten: 1,
      datensaetze: 5,
    });
  });

  // 3E-000269 (Review): nur auf Dateisystemen ohne Unterscheidung der Schreibung;
  // unter Linux gilt der Fall als übersprungen statt als bestanden.
  it.runIf(process.platform === 'win32' || process.platform === 'darwin')(
    'nimmt die Kopf-Datei ohne Rücksicht auf die Schreibung des Pfads an',
    async () => {
      const { wurzel } = bibliothek();
      const ergebnis = await zusammen(wurzel, { tabellenMitDaten: ['library.md'] });
      expect(ergebnis.ok).toBe(true);
      expect(pfade(ergebnis)).toContain('Library•part-00002.md');
    },
  );
});

describe('Paket zusammenstellen: Steckbrief und Datei des Erstellers (4T-002769, AK5)', () => {
  it('gibt den Steckbrief ohne Zuordnung, mit Rollen, Vorgabe-Rolle und Versions-Text', async () => {
    const { wurzel } = bibliothek();
    const ergebnis = await zusammen(wurzel);
    const { text } = datei(ergebnis, 'Library Database.md');
    const behaelter = extractFrontmatter(text).data['db-database'];
    expect(behaelter.users).toBeUndefined();
    expect(text).not.toContain('anna');
    expect(text).not.toContain('vera');
    expect(behaelter.roles).toEqual({ librarian: 'all', assistant: { Library: ['update'] } });
    expect(behaelter.defaultRole).toBe('assistant');
    expect(behaelter.schemaVersion).toBe('1.0');
  });

  it('lässt jede Datei des Bereichs Byte für Byte unverändert, den Steckbrief eingeschlossen', async () => {
    const { wurzel, pfade: p } = bibliothek();
    const vorher = baum(wurzel);
    const ergebnis = await zusammen(wurzel, {
      tabellenMitDaten: ['Library.md'],
      weitere: ['Notizen/Idee.md', 'Bilder/cover.png'],
    });
    expect(ergebnis.ok).toBe(true);
    expect(baum(wurzel)).toEqual(vorher);
    expect(fs.readFileSync(p.steckbrief, 'utf8')).toBe(STECKBRIEF);
  });
});

describe('Paket zusammenstellen: weitere Dokumente und Bilder (4T-002769, AK3)', () => {
  it('nimmt gewählte Dokumente und Bilder am Ende auf, das Bild als Bytes', async () => {
    const { wurzel } = bibliothek();
    const ergebnis = await zusammen(wurzel, { weitere: ['Bilder/cover.png', 'Notizen/Idee.md'] });
    expect(ergebnis.ok).toBe(true);
    expect(pfade(ergebnis).slice(-2)).toEqual(['Bilder/cover.png', 'Notizen/Idee.md']);
    const bild = datei(ergebnis, 'Bilder/cover.png');
    expect(bild.rolle).toBe(PAKET_ROLLEN.bild);
    expect(bild.text).toBeUndefined();
    expect(Array.from(bild.bytes)).toEqual(Array.from(BILD));
    expect(datei(ergebnis, 'Notizen/Idee.md')).toMatchObject({
      rolle: PAKET_ROLLEN.dokument,
      text: '# Idee\n\nPrivat.\n',
    });
    expect(ergebnis.zaehlung).toMatchObject({ weitereDokumente: 1, bilder: 1 });
  });

  it('weist einen gewählten Pfad ab, der die Positiv-Liste nicht besteht', async () => {
    const { wurzel } = bibliothek();
    for (const pfad of [
      'Notizen/Plan.txt',
      'Area_Database.mdda',
      'Library.mdd',
      'Library.mddl',
      '.versteckt.md',
      '.area-locks/Library.md.lock',
      '../Fremd.md',
    ]) {
      const ergebnis = await zusammen(wurzel, { weitere: [pfad] });
      expect(ergebnis).toMatchObject({ ok: false, code: 'positivListe', pfad });
    }
  });

  it('weist einen gewählten Pfad ab, der nicht in der Liste der weiteren Dokumente steht', async () => {
    const { wurzel } = bibliothek();
    for (const pfad of [
      'Library Database.md',
      'Personen/Ada.md',
      'Library•part-00002.md',
      'Library.md',
      'Fehlt.md',
    ]) {
      const ergebnis = await zusammen(wurzel, { weitere: [pfad] });
      expect(ergebnis).toMatchObject({ ok: false, code: 'weitererPfadUnbekannt', pfad });
    }
  });
});

// 4T-002770: echte Beleg-Dateien im Schreib-Format der Anwendung, in beiden
// Ablage-Formen. Die Tabellen-Form führt eine Beleg-Datei neben der Kopf-Datei,
// die Kartei-Form eine neben der Tabellen-Datei und je eine neben jeder Karte;
// Alan hat keine.
function belegText(...herkunft) {
  return herkunft
    .map(([benutzer, rechner, art = ART_UPDATE]) =>
      anfuegeText(
        baueBeleg({
          art,
          id: art === ART_DEFINITION ? null : 'r-00001',
          zeitpunkt: '2026-11-22T09:00:00Z',
          vorgang: 4,
          felder: [{ name: 'title', alt: 'A', neu: 'B' }],
          herkunft: { benutzer, rechner },
        }),
      ),
    )
    .join('');
}

function mitBelegen() {
  const bereich = bibliothek();
  const { wurzel } = bereich;
  const texte = {
    'Library.mddl': belegText(['anna', 'PC-ANNA'], ['bert', 'PC-BERT']),
    'Loans.mddl': belegText(['anna', 'PC-ANNA', ART_DEFINITION]),
    'Personen/Personen.mddl': belegText(['carla', 'PC-ANNA', ART_DEFINITION]),
    'Personen/Ada.mddl': belegText(['anna', 'PC-ANNA'], ['carla', 'PC-BERT']),
  };
  for (const [pfad, text] of Object.entries(texte)) lege(wurzel, pfad, text);
  return { ...bereich, texte };
}

const ALLE_DATEN = { tabellenMitDaten: ['Library.md', 'Personen/Personen.md'] };
const BELEG_PFADE = ['Library.mddl', 'Personen/Personen.mddl', 'Personen/Ada.mddl'];
const belegeIn = (ergebnis) => ergebnis.dateien.filter((d) => d.rolle === PAKET_ROLLEN.beleg);
const inhaltVon = (d) => d.text ?? Buffer.from(d.bytes).toString('utf8');

describe('Paket zusammenstellen: Änderungsbelege (4T-002770, AK1 bis AK4)', () => {
  it('kennt genau die drei Varianten der Beschreibungs-Datei', () => {
    expect(BELEG_VARIANTEN).toEqual({ ohne: 'none', voll: 'full', ersetzt: 'anonymized' });
  });

  it('gibt in der Vorgabe und bei none keine Beleg-Datei mit, auch mit allen Daten (AK1)', async () => {
    const { wurzel } = mitBelegen();
    for (const wahl of [ALLE_DATEN, { ...ALLE_DATEN, aenderungsbelege: BELEG_VARIANTEN.ohne }]) {
      const ergebnis = await zusammen(wurzel, wahl);
      expect(ergebnis.ok).toBe(true);
      expect(pfade(ergebnis).filter((p) => p.endsWith('.mddl'))).toEqual([]);
      expect(ergebnis.zaehlung.belegDateien).toBe(0);
      expect(ergebnis.platzhalter).toBe(null);
    }
  });

  it('gibt bei full die vorhandenen Beleg-Dateien der Tabellen mit Daten Byte für Byte mit (AK2)', async () => {
    const { wurzel } = mitBelegen();
    const ergebnis = await zusammen(wurzel, {
      ...ALLE_DATEN,
      aenderungsbelege: BELEG_VARIANTEN.voll,
    });
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.dateien.map((d) => [d.pfad, d.rolle])).toEqual([
      ['Library Database.md', PAKET_ROLLEN.steckbrief],
      ['Library.md', PAKET_ROLLEN.kopf],
      ['Library•part-00002.md', PAKET_ROLLEN.segment],
      ['Library.mddl', PAKET_ROLLEN.beleg],
      ['Loans.md', PAKET_ROLLEN.kopf],
      ['Personen/Personen.md', PAKET_ROLLEN.kopf],
      ['Personen/Ada.md', PAKET_ROLLEN.karteikarte],
      ['Personen/Alan.md', PAKET_ROLLEN.karteikarte],
      ['Personen/Personen.mddl', PAKET_ROLLEN.beleg],
      ['Personen/Ada.mddl', PAKET_ROLLEN.beleg],
      ['Library Form.md', PAKET_ROLLEN.maske],
      ['Bücherliste.md', PAKET_ROLLEN.abfrage],
    ]);
    for (const pfad of BELEG_PFADE) {
      const eintrag = datei(ergebnis, pfad);
      expect(eintrag.text).toBeUndefined();
      expect(Buffer.from(eintrag.bytes).equals(fs.readFileSync(path.join(wurzel, pfad)))).toBe(
        true,
      );
    }
    expect(ergebnis.zaehlung.belegDateien).toBe(3);
    expect(ergebnis.platzhalter).toBe(null);
  });

  it('gibt die Beleg-Datei einer Tabelle ohne Daten nie mit, ihre Definition reist (AK4)', async () => {
    const { wurzel } = mitBelegen();
    for (const aenderungsbelege of [BELEG_VARIANTEN.voll, BELEG_VARIANTEN.ersetzt]) {
      const ergebnis = await zusammen(wurzel, {
        tabellenMitDaten: ['Library.md'],
        aenderungsbelege,
      });
      expect(ergebnis.ok).toBe(true);
      expect(belegeIn(ergebnis).map((d) => d.pfad)).toEqual(['Library.mddl']);
      for (const pfad of ['Loans.md', 'Personen/Personen.md'])
        expect(
          extractFrontmatter(datei(ergebnis, pfad).text).data['db-table'].fields.length,
        ).toBeGreaterThan(0);
    }
  });

  it('ersetzt bei anonymized die Namen über alle Dateien mit einer Zuordnung (AK3, AK8)', async () => {
    const { wurzel, texte } = mitBelegen();
    const vorher = baum(wurzel);
    const ergebnis = await zusammen(wurzel, {
      ...ALLE_DATEN,
      aenderungsbelege: BELEG_VARIANTEN.ersetzt,
    });
    expect(ergebnis.ok).toBe(true);
    expect(belegeIn(ergebnis).map((d) => d.pfad)).toEqual(BELEG_PFADE);
    for (const eintrag of ergebnis.dateien) {
      for (const name of ['anna', 'bert', 'carla', 'PC-ANNA', 'PC-BERT'])
        expect(inhaltVon(eintrag)).not.toContain(name);
    }
    const herkunft = (pfad) =>
      leseBelege(datei(ergebnis, pfad).text).belege.map((b) => `${b.benutzer}@${b.rechner}`);
    expect(herkunft('Library.mddl')).toEqual(['user-1@host-1', 'user-2@host-2']);
    expect(herkunft('Personen/Personen.mddl')).toEqual(['user-3@host-1']);
    expect(herkunft('Personen/Ada.mddl')).toEqual(['user-1@host-1', 'user-3@host-2']);
    expect(ergebnis.platzhalter).toEqual({ personen: 3, rechner: 2 });
    expect(ergebnis.zaehlung.belegDateien).toBe(3);
    // Die Dateien des Erstellers bleiben Byte für Byte, wie sie waren.
    expect(baum(wurzel)).toEqual(vorher);
    expect(fs.readFileSync(path.join(wurzel, 'Library.mddl'), 'utf8')).toBe(texte['Library.mddl']);
  });

  it('bricht bei anonymized mit dem Code des Bausteins und dem Pfad der Datei ab', async () => {
    const { wurzel } = mitBelegen();
    lege(wurzel, 'Personen/Ada.mddl', `${belegText(['anna', 'PC'])}\n|- kind="update"\n| title\n`);
    const wahl = { ...ALLE_DATEN, aenderungsbelege: BELEG_VARIANTEN.ersetzt };
    expect(await zusammen(wurzel, wahl)).toMatchObject({
      ok: false,
      code: 'belegBeschaedigt',
      quelle: 'ersetzeNamen',
      pfad: 'Personen/Ada.mddl',
    });
    lege(wurzel, 'Personen/Ada.mddl', `Notiz von bert\n${belegText(['anna', 'PC'])}`);
    expect(await zusammen(wurzel, wahl)).toMatchObject({
      code: 'nameAusserhalbDerZellen',
      quelle: 'ersetzeNamen',
      pfad: 'Personen/Ada.mddl',
    });
    // Ohne Ersetzen reist dieselbe Datei unverändert mit.
    expect((await zusammen(wurzel, { ...wahl, aenderungsbelege: 'full' })).ok).toBe(true);
  });
});

describe('Paket zusammenstellen: Abweisungen (4T-002769)', () => {
  it('weist eine unbekannte Tabelle und eine Wahl ohne Form ab', async () => {
    const { wurzel } = bibliothek();
    expect(await zusammen(wurzel, { tabellenMitDaten: ['Notizen/Idee.md'] })).toMatchObject({
      ok: false,
      code: 'tabelleUnbekannt',
      pfad: 'Notizen/Idee.md',
    });
    expect(FEHLER_CODES).not.toContain('belegeNichtGebaut');
    for (const wahl of [
      { weitere: 'x' },
      { tabellenMitDaten: [1] },
      { aenderungsbelege: 'ja' },
      { aenderungsbelege: null },
      { aenderungsbelege: 'Full' },
    ])
      expect(await zusammen(wurzel, wahl)).toMatchObject({ ok: false, code: 'eingabe' });
  });

  it('bricht mit dem Code des Bausteins ab, statt die Zuordnung mitzugeben', async () => {
    const { wurzel, pfade: p } = bibliothek();
    fs.writeFileSync(
      p.steckbrief,
      '---\ndb-database: { name: Library, users: { anna: librarian } }\n---\n',
    );
    expect(await zusammen(wurzel)).toMatchObject({
      ok: false,
      code: 'behaelterInline',
      quelle: 'steckbriefOhneZuordnung',
      pfad: 'Library Database.md',
    });
  });

  it('bricht mit dem Code des Bausteins ab, wenn eine Tabelle ohne Daten nicht zu leeren ist', async () => {
    const { wurzel, pfade: p } = bibliothek();
    lege(wurzel, 'Loans.md', '---\ndb-table: { fields: [{ name: book }], lastId: 1 }\n---\n');
    expect(p.loans).toBe(path.join(wurzel, 'Loans.md'));
    expect(await zusammen(wurzel)).toMatchObject({
      ok: false,
      code: 'behaelterInline',
      quelle: 'kopfDateiOhneDaten',
      pfad: 'Loans.md',
    });
    // Reisen die Daten mit, bleibt die Datei unverändert, und nichts ist zu leeren.
    const mit = await zusammen(wurzel, { tabellenMitDaten: ['Loans.md'] });
    expect(mit.ok).toBe(true);
  });

  it('meldet einen Bereich ohne Steckbrief und eine fehlende Sicht', async () => {
    const { wurzel, pfade: p } = bibliothek();
    fs.unlinkSync(p.steckbrief);
    expect(await zusammen(wurzel)).toMatchObject({ ok: false, code: 'keinSteckbrief' });
    expect(await stellePaketZusammen({ fsp: NUR_LESEN, wurzel, sicht: null })).toMatchObject({
      ok: false,
      code: 'keineSicht',
    });
    expect(FEHLER_CODES).toContain('rolleDoppelt');
  });

  it('weist einen Bereich mit mehr als einem Steckbrief ab und nennt alle (Etappe 3)', async () => {
    const { wurzel } = bibliothek({ zweiterSteckbrief: true });
    const erwartet = {
      ok: false,
      code: 'mehrereSteckbriefe',
      pfade: ['Library Database.md', 'Zz Archiv/Zweiter Steckbrief.md'],
    };
    expect(
      await sammleDatenbank({ fsp: NUR_LESEN, wurzel, sicht: await sichtVon(wurzel) }),
    ).toEqual(expect.objectContaining(erwartet));
    // Auch mit allen Daten entsteht kein Inhalt, der einen der beiden trüge.
    expect(await zusammen(wurzel, { tabellenMitDaten: ['Library.md'] })).toMatchObject(erwartet);
    expect(FEHLER_CODES).toContain('mehrereSteckbriefe');
  });

  // 4T-003456: Der Text trüge im Paket Ersatzzeichen statt der Umlaute.
  it('weist eine Text-Datei ab, die nicht in UTF-8 vorliegt, und nennt sie', async () => {
    const texte = ['Library Database.md', 'Bücherliste.md', 'Library Form.md', 'Loans.md'];
    for (const pfad of [...texte, 'Personen/Ada.md', 'Notizen/Idee.md']) {
      const { wurzel } = bibliothek();
      const datei = path.join(wurzel, pfad);
      const wahl = {
        tabellenMitDaten: ['Loans.md', 'Personen/Personen.md'],
        weitere: ['Notizen/Idee.md'],
      };
      fs.appendFileSync(datei, 'Ersatzzeichen \uFFFD\n');
      expect((await zusammen(wurzel, wahl)).ok, pfad).toBe(true);
      fs.appendFileSync(datei, Buffer.from('Öl\n', 'latin1'));
      expect(await zusammen(wurzel, wahl)).toMatchObject({ ok: false, code: 'keinUtf8', pfad });
      // Scheitert das zweite Lesen, reist die Datei ebenso wenig mit.
      let gelesen = 0;
      const sicht = await sichtVon(wurzel);
      const fsp = {
        ...NUR_LESEN,
        readFile: async (p, ...rest) => {
          if (path.resolve(p) === path.resolve(datei) && ++gelesen === 2) throw new Error('weg');
          return NUR_LESEN.readFile(p, ...rest);
        },
      };
      expect(await stellePaketZusammen({ fsp, wurzel, sicht, ...wahl })).toMatchObject({
        ok: false,
        code: 'lesenFehlgeschlagen',
        pfad,
      });
    }
  });

  it('verlangt einen Dateizugriff mit readFile und stat', async () => {
    const { wurzel } = bibliothek();
    const sicht = await sichtVon(wurzel);
    await expect(
      sammleDatenbank({ fsp: { readFile: NUR_LESEN.readFile }, wurzel, sicht }),
    ).rejects.toThrow(TypeError);
  });
});
