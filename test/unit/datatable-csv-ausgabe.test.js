// 4T-002639 (Epic 3E-000268, Story 4S-001210): Ausgeben einer Datentabelle
// als CSV-Datei. Zwei Teile, beide ohne Anzeige:
//
//   1. Die reine Funktion, die aus dem Modell der Datentabelle die Zeilen,
//      Spalten-Typen und den Namens-Vorschlag bildet.
//   2. Der Kanal des Haupt-Prozesses mit einer Attrappe des Speichern-Dialogs
//      und echten Dateien in einem Temp-Ordner.
//
// **Gemessen wird an der geschriebenen Datei**, nicht an einem Zwischenstand:
// Die Datei wird mit dem Leser des CSV-Bausteins zurückgelesen. Der Weg vom
// Text der Datentabelle bis zur Datei läuft durch beide Teile, so wie das
// Kommando sie hintereinander ruft.
//
// Abgedeckt: berechnete Spalte, mehrzeiliger Wert, Wert mit senkrechtem
// Strich, Fehler-Zelle, leere Tabelle, Tabelle ohne gespeicherte Spalte,
// Schutz ein und aus, Tabulator, Abbrechen im Dialog, strenge Form der
// Parameter, Größen-Grenze, Vorgabe des Trennzeichens ohne Tor der Datenbank.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parsePerspectiveDatatable } from '../../src/shared/markdown/perspective-datatable.js';
import { csvAusDatentabelle, csvDateiname } from '../../src/shared/csv/datatable-csv-rows.js';
import {
  registerDatatableCsvExportIpc,
  DT_CSV_CODES,
} from '../../src/main/ipc/datatable-csv-export.js';
import { parseCsv } from '../../src/shared/csv/csv-reader.js';
import { unprotectCell } from '../../src/shared/csv/csv-formula-guard.js';

let tmpDirs = [];

afterEach(() => {
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* Windows hält die Datei manchmal noch */
    }
  }
  tmpDirs = [];
});

function tempOrdner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-dt-csv-'));
  tmpDirs.push(dir);
  return dir;
}

const DATENTABELLE = [
  'table: Ausgaben',
  'columns: Name "Bezeichnung":text, Datum:date, Start:time, Betrag:number(2), Erledigt:boolean, Doppelt:number = Betrag * 2',
  '| =Formel | 2026-07-08 | 09:30 | -5 | x |',
  '| A \\| B | 2026-07-09 | 10:00 | 12.50 |  |',
  '| Fehler | kein-datum | 11:00 | 1 | x |',
].join('\n');

// --- Aufbau des Kanals mit Dialog-Attrappe -----------------------------------

function aufbau({
  ziel = null,
  abbrechen = false,
  locale = 'de-DE',
  listentrennzeichen = null,
  maxBytes = 5 * 1024 * 1024,
} = {}) {
  const kanaele = new Map();
  const aufrufe = { speichern: [] };
  registerDatatableCsvExportIpc((kanal, fn) => kanaele.set(kanal, fn), {
    app: { getSystemLocale: () => locale },
    dialog: {
      showSaveDialog: async (_fenster, optionen) => {
        aufrufe.speichern.push(optionen);
        return abbrechen ? { canceled: true } : { canceled: false, filePath: ziel };
      },
    },
    senderWindow: () => null,
    tForWindow: (_win, key) => key,
    MAX_EMBED_BYTES: maxBytes,
    leseListentrennzeichen: () => listentrennzeichen,
  });
  const ruf = (kanal, params) => kanaele.get(kanal)({ sender: { id: 1 } }, params);
  return { ruf, aufrufe, kanaele };
}

// Der Weg des Kommandos: Text der Datentabelle -> Zeilen -> Kanal -> Datei.
async function ausgeben(body, { trennzeichen = ';', schutz = true, ...rest } = {}) {
  const dir = tempOrdner();
  const ziel = path.join(dir, 'aus.csv');
  const gefasst = csvAusDatentabelle(parsePerspectiveDatatable(body));
  const k = aufbau({ ziel, ...rest });
  const antwort = await k.ruf('datatable:exportCsv', {
    zeilen: gefasst.zeilen,
    typen: gefasst.typen,
    name: 'Ausgaben.csv',
    trennzeichen,
    schutz,
  });
  const roh = fs.existsSync(ziel) ? fs.readFileSync(ziel, 'utf8') : null;
  const zeilen = roh === null ? null : parseCsv(roh, { delimiter: trennzeichen }).rows;
  return { antwort, gefasst, roh, zeilen: zeilen && zeilen.map((z) => z.cells), k, ziel };
}

const gueltig = () => ({
  zeilen: [
    ['Name', 'Betrag'],
    ['Anna', '1'],
  ],
  typen: ['text', 'number'],
  name: 'Liste.csv',
  trennzeichen: ';',
  schutz: true,
});

// --- 1. Reine Funktion ---------------------------------------------------------

describe('Zeilen aus einer Datentabelle (4T-002639)', () => {
  it('Kopfzeile aus den Spalten-Namen, Rohtext in Speicher-Schreibweise, berechnete Spalte fehlt', () => {
    const g = csvAusDatentabelle(parsePerspectiveDatatable(DATENTABELLE));
    expect(g.ok).toBe(true);
    expect(g.zeilen[0]).toEqual(['Name', 'Datum', 'Start', 'Betrag', 'Erledigt']);
    expect(g.zeilen[1]).toEqual(['=Formel', '2026-07-08', '09:30', '-5', 'x']);
    expect(g.typen).toEqual(['text', 'date', 'time', 'number', 'boolean']);
    expect(g.berechnet).toEqual(['Doppelt']);
    expect(g.datenzeilen).toBe(3);
  });

  it('ein Wert mit senkrechtem Strich steht un-escapt in der Zeile', () => {
    const g = csvAusDatentabelle(parsePerspectiveDatatable(DATENTABELLE));
    expect(g.zeilen[2][0]).toBe('A | B');
    expect(g.zeilen[2][4]).toBe('');
  });

  it('eine Fehler-Zelle behält ihren Rohtext', () => {
    const g = csvAusDatentabelle(parsePerspectiveDatatable(DATENTABELLE));
    expect(g.zeilen[3][1]).toBe('kein-datum');
  });

  it('eine Tabelle ohne Zeilen ergibt allein die Kopfzeile', () => {
    const g = csvAusDatentabelle(parsePerspectiveDatatable('columns: A:text, B:number'));
    expect(g.zeilen).toEqual([['A', 'B']]);
    expect(g.datenzeilen).toBe(0);
  });

  it('eine Tabelle allein aus berechneten oder ohne Spalten wird abgewiesen', () => {
    expect(csvAusDatentabelle(parsePerspectiveDatatable(''))).toEqual({
      ok: false,
      grund: 'keineSpalten',
    });
    expect(csvAusDatentabelle({ columns: [{ name: 'X', type: 'number', expr: '1' }] }).ok).toBe(
      false,
    );
  });

  it('Namens-Vorschlag: Tabellen-Name, sonst Dokument, sonst Rückfall, bereinigt', () => {
    expect(csvDateiname('Ausgaben', 'C:\\Ablage\\Haushalt.md', 'Datentabelle')).toBe(
      'Ausgaben.csv',
    );
    expect(csvDateiname(null, 'C:\\Ablage\\Haushalt.md', 'Datentabelle')).toBe('Haushalt.csv');
    expect(csvDateiname(null, '/home/a/Plan 2026.md', 'Datentabelle')).toBe('Plan 2026.csv');
    expect(csvDateiname(null, null, 'Datentabelle')).toBe('Datentabelle.csv');
    expect(csvDateiname('a:b*c', null, 'X')).toBe('a_b_c.csv');
    expect(csvDateiname('..', '', 'Datentabelle')).toBe('Datentabelle.csv');
  });
});

// --- 2. Kanal und Datei ----------------------------------------------------------

describe('Kanal datatable:exportCsv (4T-002639)', () => {
  it('schreibt Kopfzeile und Zeilen; berechnete Spalte fehlt in der Datei; Schutz für Text, gültige Zahl ungeschützt', async () => {
    const { antwort, roh, zeilen, k } = await ausgeben(DATENTABELLE);
    expect(antwort).toEqual({ ok: true, datenzeilen: 3, datei: 'aus.csv' });
    expect(roh.startsWith('\uFEFF')).toBe(true);
    expect(roh).toContain('\r\n');
    expect(zeilen[0]).toEqual(['Name', 'Datum', 'Start', 'Betrag', 'Erledigt']);
    expect(zeilen[0]).not.toContain('Doppelt');
    expect(zeilen[1]).toEqual(["'=Formel", '2026-07-08', '09:30', '-5', 'x']);
    expect(unprotectCell(zeilen[1][0])).toBe('=Formel');
    expect(zeilen[2]).toEqual(['A | B', '2026-07-09', '10:00', '12.50', '']);
    expect(zeilen).toHaveLength(4);
    expect(k.aufrufe.speichern[0].defaultPath).toBe('Ausgaben.csv');
    expect(k.aufrufe.speichern[0].title).toBe('datatable.csvExport.title');
  });

  // 4T-002688 (Sicherheits-Review, Befunde 1 und 2): Kopfzeile und ungültige
  // Rohwerte mit Auslöser geschützt; die Gültigkeit bestimmt der Kanal selbst.
  it('schützt Kopfzellen und ungültige Werte mit Auslöser, eine gültige negative Zahl nicht', async () => {
    const ziel = path.join(tempOrdner(), 'aus.csv');
    const k = aufbau({ ziel });
    const zeilen = [
      ['=Name', 'Betrag', 'Datum', 'Zeit', 'Ja'],
      ['@A', '-5', '-1', '+1', '=x'],
      ['B', '=1', '2026-01-02', '09:30', 'x'],
    ];
    const p = { ...gueltig(), zeilen, typen: ['text', 'number', 'date', 'time', 'boolean'] };
    expect((await k.ruf('datatable:exportCsv', p)).ok).toBe(true);
    const roh = fs.readFileSync(ziel, 'utf8');
    const gelesen = parseCsv(roh, { delimiter: ';' }).rows.map((r) => r.cells);
    expect(gelesen).toEqual([
      ["'=Name", 'Betrag', 'Datum', 'Zeit', 'Ja'],
      ["'@A", '-5', "'-1", "'+1", "'=x"],
      ['B', "'=1", '2026-01-02', '09:30', 'x'],
    ]);
    expect(gelesen.map((z) => z.map(unprotectCell))).toEqual(zeilen);
    // Ohne Haken Byte für Byte der Rohtext.
    const ohne = path.join(tempOrdner(), 'ohne.csv');
    await aufbau({ ziel: ohne }).ruf('datatable:exportCsv', { ...p, schutz: false });
    const erwartet = zeilen.map((z) => `${z.join(';')}\r\n`).join('');
    expect(fs.readFileSync(ohne, 'utf8')).toBe(`\uFEFF${erwartet}`);
  });

  it('ohne Schutz bleibt der Text unverändert', async () => {
    const { zeilen } = await ausgeben(DATENTABELLE, { schutz: false });
    expect(zeilen[1][0]).toBe('=Formel');
  });

  it('Tabulator als Trennzeichen', async () => {
    const { roh, zeilen } = await ausgeben(DATENTABELLE, { trennzeichen: '\t' });
    expect(roh).toContain('Name\tDatum');
    expect(zeilen[1][3]).toBe('-5');
  });

  it('ein mehrzeiliger Wert steht in Anführungszeichen mit echten Zeilenumbrüchen', async () => {
    const dir = tempOrdner();
    const ziel = path.join(dir, 'aus.csv');
    const k = aufbau({ ziel });
    const p = gueltig();
    p.zeilen[1][0] = 'Zeile 1\nZeile "2"; Ende';
    expect((await k.ruf('datatable:exportCsv', p)).ok).toBe(true);
    const roh = fs.readFileSync(ziel, 'utf8');
    expect(roh).toContain('"Zeile 1\nZeile ""2""; Ende"');
    expect(parseCsv(roh, { delimiter: ';' }).rows[1].cells[0]).toBe('Zeile 1\nZeile "2"; Ende');
  });

  it('Abbrechen im Speichern-Dialog schreibt nichts', async () => {
    const { antwort, roh, k } = await ausgeben(DATENTABELLE, { abbrechen: true });
    expect(antwort).toEqual({ ok: false, canceled: true });
    expect(roh).toBeNull();
    expect(k.aufrufe.speichern).toHaveLength(1);
  });

  it('weist eine ungültige Form ab, ohne den Dialog zu zeigen', async () => {
    const k = aufbau({ ziel: path.join(tempOrdner(), 'x.csv') });
    const faelle = [
      null,
      { ...gueltig(), name: '..\\boese.csv' },
      { ...gueltig(), name: 'C:\\Temp\\x.csv' },
      { ...gueltig(), name: '..' },
      { ...gueltig(), name: '' },
      { ...gueltig(), trennzeichen: '|' },
      { ...gueltig(), schutz: 'ja' },
      { ...gueltig(), typen: ['text', 'zahl'] },
      { ...gueltig(), typen: [] },
      { ...gueltig(), zeilen: [] },
      { ...gueltig(), zeilen: [['Name', 'Betrag'], ['Anna']] },
      {
        ...gueltig(),
        zeilen: [
          ['Name', 'Betrag'],
          ['Anna', 1],
        ],
      },
      { ...gueltig(), zeilen: 'Name;Betrag' },
    ];
    for (const params of faelle) {
      expect(await k.ruf('datatable:exportCsv', params)).toEqual({
        ok: false,
        code: DT_CSV_CODES.unavailable,
      });
    }
    expect(k.aufrufe.speichern).toHaveLength(0);
  });

  it('weist einen Auftrag über der Größen-Grenze ab, ohne den Dialog zu zeigen', async () => {
    const k = aufbau({ ziel: path.join(tempOrdner(), 'x.csv'), maxBytes: 20 });
    const p = gueltig();
    p.zeilen.push(['x'.repeat(30), '2']);
    expect(await k.ruf('datatable:exportCsv', p)).toEqual({
      ok: false,
      code: DT_CSV_CODES.zuGross,
    });
    expect(k.aufrufe.speichern).toHaveLength(0);
  });
});

describe('Kanal datatable:csvVorgabe (4T-002639)', () => {
  it('folgt dem Listentrennzeichen, sonst dem Rückfall der Region, ohne Tor der Datenbank', async () => {
    expect(
      await aufbau({ locale: 'en-US', listentrennzeichen: ';' }).ruf('datatable:csvVorgabe'),
    ).toEqual({ status: 'ready', trennzeichen: ';' });
    expect(await aufbau({ locale: 'de-DE' }).ruf('datatable:csvVorgabe')).toEqual({
      status: 'ready',
      trennzeichen: ';',
    });
    expect(await aufbau({ locale: 'de-CH' }).ruf('datatable:csvVorgabe')).toEqual({
      status: 'ready',
      trennzeichen: ';',
    });
    expect(await aufbau({ locale: 'en-US' }).ruf('datatable:csvVorgabe')).toEqual({
      status: 'ready',
      trennzeichen: ',',
    });
  });
});
