// 4T-003494: Eine geteilte Tabelle, von der eine Datei fehlt, etwa weil der
// Abgleich eines Netz-Ordners sie noch nicht geliefert hat. Wer dann schreibt,
// als gäbe es ihre Datensätze nicht, vergibt Kennungen und Schlüssel doppelt,
// legt neue Datensätze in eine Datei, die beim Eintreffen der fehlenden
// überschrieben wird, und lässt in ihr die alten Spalten stehen.
//
// Von der Steuerung entschieden am 2026-12-26 (Antworten 75 und 8): Jeder
// schädliche Weg hält vor dem ersten Schreiben an und nennt die fehlende Datei.
// Was sicher ist, bleibt dem Anwender möglich; ein automatischer Auftrag hält
// immer an. Eine Tabelle ohne Verzeichnis arbeitet weiter wie bisher, eine
// vollständige wird nie abgewiesen.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { parseContainer } from '../../src/main/documents/mdd-store.js';
import { teilungsOptionen } from '../../src/main/documents/teilungs-optionen.js';
import { getCatalog } from '../../src/shared/document-assembly.js';
import { bereich, lege, STECKBRIEF } from './paket-bereich-helfer.js';
import { loeseErgebnisAuf } from '../../src/shared/database/auftrag-text.js';
import { tForLocale } from '../../src/main/menu/menu-dict.js';
import {
  TEIL_2,
  TEIL_3,
  raeumeStreckeAuf,
  zuordnung,
  kopfText,
  teil2,
  buecher,
  legeVerzeichnis,
  verweisTabelle,
  stand,
  strecke,
  HINZU,
  UMBENENNEN,
  unveraendert,
  eingelesen,
  LIEFERUNG,
  csv,
  SPRACHEN,
} from './db-geteilte-tabelle-helfer.js';

afterEach(raeumeStreckeAuf);

const GANZ = { zwei: zuordnung(2) };
const AUTOMATISCH = { automatisch: true };

// Teil 2 fehlt in der Mitte (am Namen der übrigen erkennbar), Teil 3 am Ende
// (allein am Verzeichnis erkennbar).
const FEHLT = [
  ['mittlere Datei', TEIL_2],
  ['letzte Datei', TEIL_3],
];

function ohne(datei, { verzeichnis = true, kopf = {} } = {}) {
  const wurzel = buecher({ ...GANZ, kopf });
  if (verzeichnis) legeVerzeichnis(wurzel);
  if (datei) fs.rmSync(path.join(wurzel, datei));
  return wurzel;
}

const lage = (datei) => ({ ok: false, lagen: [{ code: 'auftragTeilFehlt', datei }] });
const schemaLage = (datei) => ({ ok: false, code: 'schemaTeilFehlt', datei });
const regelLage = (datei) => ({
  ok: false,
  lagen: [{ code: 'auftragPruefBefund', naht: { code: 'regelTeilFehlt', datei } }],
});

const NEU = { art: 'create', werte: { titel: 'Neu', seiten: '1' } };
const DUNE = { id: 'r-00001', erwartet: { titel: 'Dune', seiten: '412' } };
const AENDERN = { art: 'update', ...DUNE, werte: { seiten: '9' } };
const LOESCHEN = { art: 'delete', ...DUNE };
const SCHLUESSEL = { art: 'update', ...DUNE, werte: { titel: 'Solaris' } };

// Je fehlender Datei ein Datensatz, der in ihr steht.
const DARIN = {
  [TEIL_2]: { id: 'r-00003', erwartet: { titel: 'Solaris', seiten: '224' } },
  [TEIL_3]: { id: 'r-00005', erwartet: { titel: 'Fiasko', seiten: '380' } },
};

describe.each(FEHLT)('Datensätze, es fehlt die %s', (_titel, datei) => {
  it('Anlegen hält an und nennt die Datei', async () => {
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(NEU), lage(datei));
  });

  it('Prüf-Lauf der Maske und Eröffnen einer Neuanlage geben dieselbe Auskunft', async () => {
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    const auftrag = { anweisungen: [{ tabelle: 'Buecher.md', ...NEU }] };
    await unveraendert(wurzel, () => s.schreib.pruefeAuftrag(wurzel, auftrag), lage(datei));
    await unveraendert(
      wurzel,
      () => s.schreib.eroeffneNeuanlage(wurzel, 'Buecher.md'),
      lage(datei),
    );
  });

  it('Ändern des Schlüssel-Werts hält an', async () => {
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(SCHLUESSEL), regelLage(datei));
  });

  // Die Maske schickt den Schlüssel auch dann mit, wenn er gleich bleibt.
  it.each([
    ['Text', 'titel', 'Dune'],
    ['Zahl', 'seiten', '412'],
  ])('Ändern mit unverändert mitgeschicktem Schlüssel (%s) gelingt', async (_art, feld, wert) => {
    const wurzel = ohne(datei);
    const kopf = path.join(wurzel, 'Buecher.md');
    fs.writeFileSync(kopf, fs.readFileSync(kopf, 'utf8').replace('key: titel', `key: ${feld}`));
    const s = await strecke(wurzel);
    const anderes = feld === 'titel' ? { seiten: '9' } : { titel: 'Neu' };
    const anweisung = { art: 'update', ...DUNE, werte: { [feld]: wert, ...anderes } };
    expect(await s.auftrag(anweisung)).toMatchObject({ ok: true });
  });

  it.each([
    ['Ändern', 'update', false],
    ['Ändern mit «trotzdem speichern»', 'update', true],
    ['Löschen', 'delete', false],
    ['Löschen mit «trotzdem löschen»', 'delete', true],
  ])('%s eines Datensatzes aus der fehlenden Datei nennt den richtigen Grund', async (...fall) => {
    const [, art, erzwingen] = fall;
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    const werte = art === 'update' ? { werte: { seiten: '9' } } : {};
    const anweisung = { art, ...DARIN[datei], ...werte, erzwingen };
    await unveraendert(wurzel, () => s.auftrag(anweisung), lage(datei));
  });

  it('Ändern und Löschen eines vorhandenen Datensatzes bleiben dem Anwender möglich', async () => {
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    expect(await s.auftrag(AENDERN)).toMatchObject({ ok: true });
    const danach = { titel: 'Dune', seiten: '9' };
    expect(await s.auftrag({ ...LOESCHEN, erwartet: danach })).toMatchObject({ ok: true });
    expect(fs.readFileSync(path.join(wurzel, 'Buecher.md'), 'utf8')).not.toContain('Dune');
  });

  it.each([
    ['Anlegen', NEU],
    ['Ändern', AENDERN],
    ['Löschen', LOESCHEN],
  ])('Automatischer Auftrag, %s: hält immer an', async (_art, anweisung) => {
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(anweisung, AUTOMATISCH), lage(datei));
  });
});

// «Leihe» verweist aus drei Dateien auf je ein Buch.
function mitLeihe(fehlt, schluessel = false) {
  const wurzel = ohne(null);
  const kopf = verweisTabelle('buch', 'Buecher', 'r-00001')
    .replace('db-table:', 'doc-part: v1|1|Leihe\ndb-table:')
    .replace('lastId: 1', `lastId: 3${schluessel ? '\n  key: buch' : ''}`)
    .replace('```\n', (z, stelle, ganz) => (stelle > ganz.lastIndexOf('|- id') ? '' : z));
  lege(wurzel, 'Leihe.md', kopf);
  const teil = (nr, ende) => [
    '---',
    `doc-part: v1|${nr}|Leihe`,
    '---',
    `|- id="r-0000${nr}"`,
    `| r-0000${nr}`,
    ...ende,
    '',
  ];
  lege(wurzel, 'Leihe•part-00002.md', teil(2, []).join('\n'));
  lege(wurzel, 'Leihe•part-00003.md', teil(3, ['```']).join('\n'));
  legeVerzeichnis(wurzel, 'Leihe');
  if (fehlt) fs.rmSync(path.join(wurzel, fehlt));
  return wurzel;
}

describe('Löschen, wenn von der verweisenden Tabelle eine Datei fehlt', () => {
  const UBIK = { art: 'delete', id: 'r-00002', erwartet: { titel: 'Ubik', seiten: '202' } };

  it.each([['Leihe•part-00002.md'], ['Leihe•part-00003.md']])(
    'ohne «%s» hält das Löschen an und nennt sie',
    async (datei) => {
      const wurzel = mitLeihe(datei);
      const s = await strecke(wurzel);
      // Kein sichtbarer Verweis auf r-00004: Prüfbar ist das ohne die Datei nicht.
      const eden = { art: 'delete', id: 'r-00004', erwartet: { titel: 'Eden', seiten: '270' } };
      await unveraendert(wurzel, () => s.auftrag(eden), regelLage(datei));
    },
  );

  it('mit allen Dateien weist der sichtbare Verweis ab, ein freier Datensatz geht fort', async () => {
    const wurzel = mitLeihe(null);
    const s = await strecke(wurzel);
    const vorher = stand(wurzel);
    const belegt = await s.auftrag(UBIK);
    expect(belegt).toMatchObject({ ok: false, lagen: [{ code: 'auftragPruefBefund' }] });
    expect(belegt.lagen[0].naht.code).not.toBe('regelTeilFehlt');
    expect(stand(wurzel)).toEqual(vorher);
    const eden = { art: 'delete', id: 'r-00004', erwartet: { titel: 'Eden', seiten: '270' } };
    expect(await s.auftrag(eden)).toMatchObject({ ok: true });
  });
});

// Der Schlüssel ist selbst ein Verweis: Die Zelle trägt die Kennung, genannt
// werden darf auch der Schlüssel-Wert des Ziels.
describe.each([['Leihe•part-00002.md'], ['Leihe•part-00003.md']])(
  'Ein Verweis als Schlüssel, es fehlt «%s»',
  (datei) => {
    const anweisung = (buch) => ({
      tabelle: 'Leihe.md',
      art: 'update',
      id: 'r-00001',
      erwartet: { buch: 'r-00001' },
      werte: { buch },
    });

    it.each([
      ['Kennung', 'r-00001'],
      ['Schlüssel-Wert', 'Dune'],
    ])('dasselbe Ziel als %s ist keine Änderung und gelingt', async (_art, buch) => {
      const wurzel = mitLeihe(datei, true);
      const s = await strecke(wurzel);
      expect(await s.auftrag(anweisung(buch))).toMatchObject({ ok: true });
      expect(fs.readFileSync(path.join(wurzel, 'Leihe.md'), 'utf8')).toContain('| r-00001');
    });

    it.each([
      ['Kennung', 'r-00004'],
      ['Schlüssel-Wert', 'Eden'],
    ])('ein anderes Ziel als %s hält an', async (_art, buch) => {
      const wurzel = mitLeihe(datei, true);
      const s = await strecke(wurzel);
      await unveraendert(wurzel, () => s.auftrag(anweisung(buch)), regelLage(datei));
    });
  },
);

describe.each(FEHLT)('Verweis auf eine Tabelle, es fehlt die %s', (_titel, datei) => {
  const { id, erwartet } = DARIN[datei];

  it.each([
    ['Kennung', id],
    ['Schlüssel', erwartet.titel],
  ])('Ziel in der fehlenden Datei, über %s: nennt die Datei', async (_art, buch) => {
    const wurzel = ohne(datei);
    lege(wurzel, 'Ausleihen.md', verweisTabelle('buch', 'Buecher', 'r-00001'));
    const s = await strecke(wurzel);
    const neu = { tabelle: 'Ausleihen.md', art: 'create', werte: { buch } };
    await unveraendert(wurzel, () => s.auftrag(neu), regelLage(datei));
  });

  it.each([
    ['Kennung', 'r-00001'],
    ['Schlüssel', 'Dune'],
  ])('Ziel in einer vorhandenen Datei, über %s: gelingt', async (_art, buch) => {
    const wurzel = ohne(datei);
    lege(wurzel, 'Ausleihen.md', verweisTabelle('buch', 'Buecher', 'r-00001'));
    const s = await strecke(wurzel);
    const neu = { tabelle: 'Ausleihen.md', art: 'create', werte: { buch } };
    expect(await s.auftrag(neu)).toMatchObject({ ok: true });
  });
});

describe.each(FEHLT)('Wechsel der Ablage-Form, es fehlt die %s', (_titel, datei) => {
  it.each([
    ['Tabellen-Form', false],
    ['Kartei-Form', true],
  ])('aus der %s: Vorschau und Ausführung halten an', async (_form, karten) => {
    const wurzel = ohne(datei, { kopf: { karten } });
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.wechsel.vorschau(wurzel, 'Buecher.md'), schemaLage(datei));
    const anfrage = { tabelle: 'Buecher.md', signatur: 'x' };
    await unveraendert(wurzel, () => s.wechsel.fuehreAus(wurzel, anfrage), schemaLage(datei));
  });
});

describe.each(FEHLT)('Definition, es fehlt die %s', (_titel, datei) => {
  it.each([
    ['Feld hinzufügen', HINZU],
    ['Feld löschen', { art: 'deleteField', name: 'seiten' }],
    ['Feld verschieben', { art: 'moveField', name: 'seiten', richtung: 'up' }],
  ])('%s: Vorschau und Ausführung halten an', async (_art, schritt) => {
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    const anfrage = { tabelle: 'Buecher.md', schritt };
    await unveraendert(wurzel, () => s.schema.vorschau(wurzel, anfrage), schemaLage(datei));
    await unveraendert(wurzel, () => s.schritt(schritt), schemaLage(datei));
  });

  it('Feld umbenennen bleibt möglich', async () => {
    const s = await strecke(ohne(datei));
    expect(await s.schritt(UMBENENNEN)).toMatchObject({ ok: true });
  });
});

describe.each(FEHLT)('Aktualisierung eines Pakets, es fehlt die %s', (_titel, datei) => {
  it('Vorschau und Anwenden melden das Anhalten und laufen nicht halb durch', async () => {
    const wurzel = eingelesen(GANZ);
    legeVerzeichnis(wurzel);
    const s = await strecke(wurzel);
    const vorschau = () => s.aktualisierung.vorschau(wurzel, { lieferung: LIEFERUNG });
    const v = await vorschau();
    expect(v.ok, JSON.stringify(v)).toBe(true);
    fs.rmSync(path.join(wurzel, datei));
    await unveraendert(wurzel, vorschau, schemaLage(datei));
    const wende = () =>
      s.aktualisierung.wende(wurzel, { lieferung: LIEFERUNG, signatur: v.signatur });
    await unveraendert(wurzel, wende, schemaLage(datei));
  });
});

describe.each(FEHLT)('Ausgeben und Einlesen, es fehlt die %s', (_titel, datei) => {
  const csvLage = { ok: false, code: 'csvTeilFehlt', datei };

  it('CSV-Ausgabe: abgewiesen mit der Datei, nichts geschrieben', async () => {
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => csv(s), csvLage);
    expect(fs.existsSync(s.ziel)).toBe(false);
  });

  it('CSV-Ausgabe: eine vorhandene Ziel-Datei bleibt, wie sie ist', async () => {
    const wurzel = ohne(datei);
    const s = await strecke(wurzel);
    fs.writeFileSync(s.ziel, 'frühere Ausgabe', 'utf8');
    await unveraendert(wurzel, () => csv(s), csvLage);
    expect(fs.readFileSync(s.ziel, 'utf8')).toBe('frühere Ausgabe');
  });

  it('Paket mit Daten: schon die Wahl nennt die Datei, ein vorhandenes Paket bleibt', async () => {
    const wurzel = ohne(datei);
    lege(wurzel, 'Bibliothek.md', STECKBRIEF);
    const s = await strecke(wurzel);
    const erwartet = { ok: false, code: 'teilFehlt', datei };
    fs.writeFileSync(s.ziel, 'früheres Paket', 'utf8');
    await unveraendert(wurzel, () => s.ruf('database:paketWahl'), erwartet);
    const wahl = { tabellenMitDaten: ['Buecher.md'], weitere: [], aenderungsbelege: 'none' };
    const params = { ...wahl, bestaetigt: true, signatur: 'x' };
    await unveraendert(wurzel, () => s.ruf('database:exportPaket', params), erwartet);
    expect(fs.readFileSync(s.ziel, 'utf8')).toBe('früheres Paket');
  });

  it('CSV-Einlesen: abgewiesen beim Öffnen und noch beim Anwenden', async () => {
    const wurzel = buecher(GANZ);
    legeVerzeichnis(wurzel);
    const s = await strecke(wurzel);
    fs.writeFileSync(s.ziel, 'titel;seiten\nNeu;1\n', 'utf8');
    const oeffne = () => s.ruf('database:csvImportOpen', { tabelle: 'Buecher' });
    const offen = await oeffne();
    expect(offen.ok).toBe(true);
    const params = { vorgang: offen.vorgang, trennzeichen: ';', angaben: {} };
    const { plan } = await s.ruf('database:csvImportPlan', params);
    fs.rmSync(path.join(wurzel, datei));
    const wende = () => s.ruf('database:csvImportApply', { ...params, signatur: plan.signatur });
    await unveraendert(wurzel, wende, csvLage);
    await unveraendert(wurzel, oeffne, csvLage);
  });
});

describe('Texte der Meldungen', () => {
  it.each([
    'database.auftrag.auftragTeilFehlt',
    'database.auftrag.regelTeilFehlt',
    'database.fields.error.schemaTeilFehlt',
    'database.csvExport.error.csvTeilFehlt',
    'database.csvImport.error.csvTeilFehlt',
    'database.paketExport.error.teilFehlt',
    'database.paketImport.error.schemaTeilFehlt',
  ])('%s steht in jeder Sprache und nennt die Datei', (key) => {
    for (const sprache of SPRACHEN) {
      expect(tForLocale(sprache, key)).not.toBe(key);
      expect(tForLocale(sprache, key)).toContain('{datei}');
    }
  });

  it.each(SPRACHEN)('Maske, «%s»: ohne offenen Platzhalter', async (sprache) => {
    const s = await strecke(ohne(TEIL_2));
    const t = (key) => tForLocale(sprache, key);
    const [{ text }] = loeseErgebnisAuf(await s.auftrag(NEU), { t, sprache });
    expect(text).toContain(`«${TEIL_2}»`);
    expect(text).not.toMatch(/[{}]/);
  });
});

describe('Nichts wird ohne Grund angehalten', () => {
  const ALLE = [
    ['Anlegen', NEU],
    ['Ändern', AENDERN],
    ['Schlüssel ändern', { ...SCHLUESSEL, werte: { titel: 'Frei' } }],
    ['Löschen', LOESCHEN],
  ];

  it.each(ALLE)('vollständige Tabelle, %s: gelingt auch automatisch', async (_art, anweisung) => {
    const s = await strecke(ohne(null));
    expect(await s.auftrag(anweisung, AUTOMATISCH)).toMatchObject({ ok: true });
  });

  it.each(ALLE)('ohne Verzeichnis und ohne Lücke, %s: wie bisher', async (_art, anweisung) => {
    const s = await strecke(ohne(TEIL_3, { verzeichnis: false }));
    expect(await s.auftrag(anweisung, AUTOMATISCH)).toMatchObject({ ok: true });
  });

  it('ein Verzeichnis, das weniger Dateien nennt als vorhanden, hält nichts an', async () => {
    const wurzel = ohne(null);
    legeVerzeichnis(wurzel, 'Buecher', 2);
    const s = await strecke(wurzel);
    expect(await s.auftrag(NEU, AUTOMATISCH)).toMatchObject({ ok: true });
  });

  it('eine unlesbare Begleitdatei zählt wie keine und bleibt byte-gleich', async () => {
    const wurzel = ohne(TEIL_3, { verzeichnis: false });
    const mdd = lege(wurzel, 'Buecher.mdd', '{ defekt');
    const s = await strecke(wurzel);
    expect(await s.auftrag(NEU, AUTOMATISCH)).toMatchObject({ ok: true });
    expect(fs.readFileSync(mdd, 'utf8')).toBe('{ defekt');
  });

  it('nach dem Zurücklegen der Datei gelingt derselbe Auftrag', async () => {
    const wurzel = ohne(TEIL_2);
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(NEU), lage(TEIL_2));
    lege(wurzel, TEIL_2, teil2(zuordnung(2)).join('\n'));
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true, ergebnisse: [{ id: 'r-00007' }] });
  });

  it.each([[true], [false]])(
    'vollständige Tabelle, Verzeichnis %s: CSV-Datei und Paket entstehen wie bisher',
    async (verzeichnis) => {
      const wurzel = buecher(GANZ);
      if (verzeichnis) legeVerzeichnis(wurzel);
      lege(wurzel, 'Bibliothek.md', STECKBRIEF);
      const s = await strecke(wurzel);
      expect(await csv(s)).toMatchObject({ ok: true });
      expect(fs.readFileSync(s.ziel, 'utf8').match(/^r-\d{5};/gm)).toHaveLength(6);
      expect(await s.ruf('database:paketWahl')).toMatchObject({ ok: true });
    },
  );

  // Eine Ersatz-Datei mit dem Namen der fehlenden und allein der
  // Zuordnungs-Zeile ist eine vollständige Datei der Tabelle.
  it('eine leere Ersatz-Datei für die mittlere Datei hebt das Anhalten auf', async () => {
    const wurzel = ohne(TEIL_2);
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(NEU, AUTOMATISCH), lage(TEIL_2));
    lege(wurzel, TEIL_2, '---\ndoc-part: v1|2|Buecher\n---\n');
    expect(await s.auftrag(NEU, AUTOMATISCH)).toMatchObject({
      ok: true,
      ergebnisse: [{ id: 'r-00007' }],
    });
    expect(await s.schritt(HINZU)).toMatchObject({ ok: true });
  });

  it('ohne Begleitdatei arbeitet die Tabelle nach dem Verlust der letzten Datei weiter', async () => {
    const wurzel = ohne(TEIL_3);
    const s = await strecke(wurzel);
    await unveraendert(wurzel, () => s.auftrag(NEU), lage(TEIL_3));
    fs.rmSync(path.join(wurzel, 'Buecher.mdd'));
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true, ergebnisse: [{ id: 'r-00007' }] });
  });
});

it.skipIf(!darfVerknuepfen())(
  'eine Verknüpfung als Begleitdatei zählt nicht als Verzeichnis',
  async () => {
    const wurzel = ohne(TEIL_3);
    const fremd = path.join(bereich(), 'Fremd.mdd');
    fs.renameSync(path.join(wurzel, 'Buecher.mdd'), fremd);
    fs.symlinkSync(fremd, path.join(wurzel, 'Buecher.mdd'), 'file');
    const s = await strecke(wurzel);
    expect(await s.auftrag(NEU)).toMatchObject({ ok: true, ergebnisse: [{ id: 'r-00007' }] });
  },
);

function darfVerknuepfen() {
  const ordner = bereich();
  try {
    fs.symlinkSync(path.join(ordner, 'ziel'), path.join(ordner, 'probe'), 'file');
    return true;
  } catch (err) {
    // Der Code hängt am System und am Datenträger; ohne Code ist es kein
    // Nein des Dateisystems.
    if (err.code) return false;
    throw err;
  }
}

describe('Teilt ein Auftrag die Tabelle, entsteht das Verzeichnis im selben Vorgang', () => {
  // Eine ungeteilte Tabelle knapp unter der Grenze; der nächste Datensatz teilt sie.
  function grosse() {
    const kopf = kopfText({ stand: 99999 }).replace('doc-part: v1|1|Buecher\n', '');
    const { schwelle } = teilungsOptionen(kopf);
    let text = kopf;
    let nr = 2;
    while (Buffer.byteLength(text) + 2000 < schwelle) {
      nr += 1;
      text += `|- id="r-${String(nr).padStart(5, '0')}"\n| N${nr}-${'x'.repeat(900)}\n| 1\n`;
    }
    const wurzel = bereich();
    lege(wurzel, 'Buecher.md', `${text.replace('99999', String(nr))}\`\`\`\n`);
    return wurzel;
  }
  const LANG = { art: 'create', werte: { titel: 'y'.repeat(3000), seiten: '1' } };
  const verzeichnis = (wurzel) => {
    const pfad = path.join(wurzel, 'Buecher.mdd');
    if (!fs.existsSync(pfad)) return null;
    const { ok, container } = parseContainer(fs.readFileSync(pfad, 'utf8'));
    return ok ? { container, teile: getCatalog(container)?.parts.map((t) => t.basename) } : null;
  };

  it('die Begleitdatei nennt danach beide Dateien, und ohne die zweite hält das Anlegen an', async () => {
    const wurzel = grosse();
    const s = await strecke(wurzel);
    expect(await s.auftrag(LANG)).toMatchObject({ ok: true });
    expect(fs.existsSync(path.join(wurzel, TEIL_2))).toBe(true);
    expect(verzeichnis(wurzel)?.teile).toEqual(['Buecher', 'Buecher•part-00002']);
    fs.rmSync(path.join(wurzel, TEIL_2));
    await unveraendert(wurzel, () => s.auftrag(NEU), lage(TEIL_2));
  });

  // Das Ändern bleibt dem Anwender möglich; wächst die Tabelle dabei über die
  // Grenze, bräuchte sie eine neue Datei, womöglich unter dem fehlenden Namen.
  it('wächst die Tabelle beim Ändern um eine Datei, hält auch das Ändern an', async () => {
    const wurzel = grosse();
    const kopf = path.join(wurzel, 'Buecher.md');
    const text = fs.readFileSync(kopf, 'utf8');
    fs.writeFileSync(
      kopf,
      text.replace('---\n', '---\ndoc-part: v1|1|Buecher\n').replace('  key: titel\n', ''),
    );
    legeVerzeichnis(wurzel, 'Buecher', 2);
    const s = await strecke(wurzel);
    const lang = { art: 'update', ...DUNE, werte: { titel: 'y'.repeat(3000) } };
    // Die Vorgangs-Nummer ist an dieser Stelle schon gezogen, sonst entsteht nichts.
    const ohneZaehler = () => stand(wurzel).filter(([n]) => n !== 'Area_Database.mdda');
    const vorher = ohneZaehler();
    expect(await s.auftrag(lang)).toMatchObject(lage(TEIL_2));
    expect(ohneZaehler()).toEqual(vorher);
  });

  // Symbolische Verknüpfungen brauchen unter Windows ein eigenes Recht. Ohne es
  // werden die Fälle übersprungen; ein übersprungener Fall belegt nichts.
  it.skipIf(!darfVerknuepfen()).each([
    ['auf eine fremde Begleitdatei', true],
    ['ins Leere', false],
  ])('eine Verknüpfung %s bleibt stehen und wird nicht übernommen', async (_art, da) => {
    const wurzel = grosse();
    const fremd = path.join(bereich(), 'Fremd.mdd');
    legeVerzeichnis(path.dirname(fremd), 'Fremd', 1);
    const vorher = fs.readFileSync(fremd, 'utf8');
    if (!da) fs.rmSync(fremd);
    const pfad = path.join(wurzel, 'Buecher.mdd');
    fs.symlinkSync(fremd, pfad, 'file');
    const s = await strecke(wurzel);
    expect(await s.auftrag(LANG)).toMatchObject({ ok: true });
    expect(fs.existsSync(path.join(wurzel, TEIL_2))).toBe(true);
    expect(fs.lstatSync(pfad).isSymbolicLink()).toBe(true);
    expect(fs.existsSync(fremd)).toBe(da);
    if (da) expect(fs.readFileSync(fremd, 'utf8')).toBe(vorher);
  });

  // Unter Windows lässt sich eine schreibgeschützte Datei nicht ersetzen, sonst
  // entscheidet das Recht am Ordner. Die Tabelle wird in jedem Fall geschrieben.
  it.each([[false], [true]])(
    'Begleitdatei schreibgeschützt %s: Der Auftrag und der nächste gelingen',
    async (geschuetzt) => {
      const wurzel = grosse();
      legeVerzeichnis(wurzel, 'Buecher', 1);
      const pfad = path.join(wurzel, 'Buecher.mdd');
      const vorher = fs.readFileSync(pfad);
      if (geschuetzt) fs.chmodSync(pfad, 0o444);
      try {
        const s = await strecke(wurzel);
        expect(await s.auftrag(LANG)).toMatchObject({ ok: true });
        expect(fs.existsSync(path.join(wurzel, TEIL_2))).toBe(true);
        expect(await s.auftrag(NEU)).toMatchObject({ ok: true });
        if (geschuetzt && process.platform === 'win32')
          expect(fs.readFileSync(pfad).equals(vorher)).toBe(true);
        else expect(verzeichnis(wurzel)?.teile).toEqual(['Buecher', 'Buecher•part-00002']);
      } finally {
        fs.chmodSync(pfad, 0o644);
      }
    },
  );

  it('eine vorhandene Begleitdatei behält ihren übrigen Inhalt', async () => {
    const wurzel = grosse();
    legeVerzeichnis(wurzel, 'Buecher', 1);
    const pfad = path.join(wurzel, 'Buecher.mdd');
    const vorher = JSON.parse(fs.readFileSync(pfad, 'utf8'));
    fs.writeFileSync(pfad, JSON.stringify({ ...vorher, eigenes: { a: 1 } }));
    const s = await strecke(wurzel);
    expect(await s.auftrag(LANG)).toMatchObject({ ok: true });
    expect(verzeichnis(wurzel)).toMatchObject({
      container: { eigenes: { a: 1 }, history: vorher.history },
      teile: ['Buecher', 'Buecher•part-00002'],
    });
  });
});
