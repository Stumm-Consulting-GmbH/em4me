// 4T-002634 (Epic 3E-000268, Story 4S-001207): Das Ausgeben einer Tabelle als
// CSV-Datei in der realen Anordnung.
//
// **DB-AUS-01:** Handgriff «Als CSV ausgeben…» an der Tabelle in der Übersicht der
// Datenbank, Dialog mit Trennzeichen und Schutz, Speichern-Dialog des
// Haupt-Prozesses, geschriebene Datei. Dazu das Abbrechen im Speichern-Dialog,
// das nichts schreibt (AK3 des Tasks).
//
// **Warum es diesen Fall geben muss, obwohl die Unit-Fälle grün sind.** Die Kette
// reicht vom Knopf der Übersichts-Seite über die Brücke und den Kanal
// `database:exportCsv`, der den gebundenen Bereich des Fensters und die Sicht des
// Index braucht, bis in die Datei-Schicht. Bereich und Index gibt es erst in der
// laufenden Anwendung.
//
// **Der Speichern-Dialog wird im Haupt-Prozess ersetzt** (Muster
// `html-export.spec.js`): Der Kanal holt `dialog.showSaveDialog` beim Aufruf, die
// Attrappe liefert den Zielpfad im Temp-Ordner oder den Abbruch.
//
// **Geprüft wird an Klassen, am Inhalt der geschriebenen Datei und an vollen
// Sätzen der deutschen Oberfläche**: Die Vorgabe der Prüf-Umgebung ist Deutsch
// (`DEFAULT_TEST_SETTINGS` in `test/e2e/helpers/app.js`). Zahlen der Vorschau und
// des Berichts stehen deshalb als ganzer Satz aus dem deutschen Katalog da
// (4T-002688), damit eine falsche Zahl wie 12 statt 1 nicht grün bleibt.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, oeffneDokumentImFenster } = require('../helpers/app');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');
const { SEL } = require('../helpers/selectors');
// 4T-002638: DB-AUS-06 prüft die Rückfrage in der deutschen Oberfläche.
const DE = require('../../../src/i18n/de.json');

// 4T-002688: Ein Zahl-Satz der deutschen Oberfläche in Einzahl oder Mehrzahl,
// mit eingesetzter Zahl, wie der Dialog des Einlesens ihn bildet.
function satz(key, n) {
  return DE[`${key}.${n === 1 ? 'one' : 'other'}`].split('{n}').join(String(n));
}

// Eine Zeile der Gründe mit Anzahl und Zeilen-Nummer; der Grund selbst ist frei.
function gruendeZeile(n, zeilen) {
  const [vorne, hinten] = DE['database.csvImport.reasonLine']
    .split('{n}')
    .join(String(n))
    .split('{zeilen}')
    .join(zeilen)
    .split('{grund}');
  const roh = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${roh(vorne)}.+${roh(hinten)}$`);
}

const PANE = '.pane-group[data-pane="0"]';
const UEBERSICHT = `${PANE} .pane-system .db-overview-page`;
const DIALOG = '.db-csv-export-modal';

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht kippen */
  }
}

const LIBRARY = [
  '---',
  'db-table:',
  '  lastId: 2',
  '  fields:',
  '    - name: Titel',
  '    - name: Preis',
  '      type: number',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| =Formel',
  '| -5',
  '|- id="r-00002"',
  '| Größe',
  '| 12.5',
  '```',
  '',
].join('\n');

function baueBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-aus-'));
  fs.writeFileSync(
    path.join(wurzel, 'Datenbank.md'),
    ['---', 'db-database:', '  name: Bibliothek', '---', '', 'Beschreibung.', ''].join('\n'),
    'utf8',
  );
  fs.writeFileSync(path.join(wurzel, 'Library.md'), LIBRARY, 'utf8');
  const ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-ziel-'));
  return { wurzel, ablage };
}

async function bindeBereich(page, wurzel) {
  await expect
    .poll(async () => {
      const ergebnis = await page.evaluate((p) => window.api.openAreaPath(p), wurzel);
      return !!(ergebnis && ergebnis.ok !== false);
    })
    .toBe(true);
  await expect.poll(() => page.title()).toContain('(Bereich');
}

async function oeffneUebersicht(page) {
  await page.evaluate(() => {
    document.dispatchEvent(
      new CustomEvent('scg:open-system-page', { detail: { pageId: 'database-overview' } }),
    );
  });
  const uebersicht = page.locator(UEBERSICHT);
  await expect(uebersicht).toBeVisible({ timeout: 20000 });
  return uebersicht;
}

// Die Übersicht holt ihre Auskunft beim Öffnen einmal; läuft der Bereichs-Index
// dann noch an, steht der Handgriff noch nicht da (Muster DB-KON-01).
async function warteAufHandgriff(uebersicht) {
  const knopf = uebersicht.locator('.db-overview-export-csv');
  await expect
    .poll(
      async () => {
        if ((await knopf.count()) > 0) return true;
        const neu = uebersicht.locator('.db-overview-refresh');
        if (await neu.isEnabled()) await neu.click();
        return false;
      },
      { timeout: 30000, intervals: [500] },
    )
    .toBe(true);
  return knopf;
}

// Ersetzt den Speichern-Dialog im Haupt-Prozess und zählt seine Aufrufe.
async function ersetzeSpeichernDialog(app, ergebnis) {
  await hauptSenden(
    app,
    ({ dialog }, payload) => {
      globalThis.__csvDialogAufrufe = 0;
      dialog.showSaveDialog = async () => {
        globalThis.__csvDialogAufrufe += 1;
        return payload;
      };
    },
    ergebnis,
  );
}

test.describe('DB-AUS-01: Tabelle als CSV-Datei ausgeben (4T-002634)', () => {
  test('Handgriff in der Übersicht bis zur geschriebenen Datei; Abbrechen schreibt nichts', async () => {
    const { wurzel, ablage } = baueBereich();
    const ziel = path.join(ablage, 'Library.csv');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufHandgriff(uebersicht);
      await expect(knopf).toHaveCount(1);

      // AK3: Abbrechen im Speichern-Dialog schreibt nichts.
      await ersetzeSpeichernDialog(app, { canceled: true });
      await knopf.click();
      const dialog = page.locator(DIALOG);
      await expect(dialog).toHaveCount(1);
      // Der Handgriff kennt seine Tabelle: keine Tabellen-Wahl, Schutz gesetzt.
      await expect(dialog.locator('.db-csv-export-table')).toHaveCount(0);
      await expect(dialog.locator('.db-csv-export-protect')).toBeChecked();
      await dialog.locator('.db-csv-export-ok').click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => hauptLesen(app, () => globalThis.__csvDialogAufrufe)).toBe(1);
      expect(fs.readdirSync(ablage)).toEqual([]);

      // AK1: Ausgeben mit Semikolon und Schutz.
      await ersetzeSpeichernDialog(app, { canceled: false, filePath: ziel });
      await knopf.click();
      await expect(dialog).toHaveCount(1);
      await dialog.locator('.db-csv-export-delimiter').selectOption(';');
      await dialog.locator('.db-csv-export-ok').click();
      await expect.poll(() => fs.existsSync(ziel), { timeout: 20000 }).toBe(true);
      expect(fs.readFileSync(ziel, 'utf8')).toBe(
        "\uFEFFdb-record;Titel;Preis\r\nr-00001;'=Formel;-5\r\nr-00002;Größe;12.5\r\n",
      );
      // Ausgeben liest nur: Die Tabelle ist unverändert.
      expect(fs.readFileSync(path.join(wurzel, 'Library.md'), 'utf8')).toBe(LIBRARY);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });

  // Story 4S-001207, AK5: Abbrechen im Dialog des Ausgebens schreibt keine Datei.
  test('Abbrechen im Dialog des Ausgebens: kein Speichern-Dialog, keine Datei', async () => {
    const { wurzel, ablage } = baueBereich();
    const ziel = path.join(ablage, 'Library.csv');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufHandgriff(uebersicht);
      await expect(knopf).toHaveCount(1);

      // Der ersetzte Speichern-Dialog würde schreiben, wenn er gerufen würde.
      await ersetzeSpeichernDialog(app, { canceled: false, filePath: ziel });
      await knopf.click();
      const dialog = page.locator(DIALOG);
      await expect(dialog).toHaveCount(1);
      await dialog.locator('.db-csv-export-cancel').click();
      await expect(dialog).toHaveCount(0);
      expect(await hauptLesen(app, () => globalThis.__csvDialogAufrufe)).toBe(0);
      expect(fs.readdirSync(ablage)).toEqual([]);

      // Gegenprobe mit demselben Ersatz: Erst «Ausgeben» ruft den Speichern-Dialog,
      // und zwar zum ersten Mal; das Abbrechen davor hat ihn nicht geöffnet.
      await knopf.click();
      await expect(dialog).toHaveCount(1);
      await dialog.locator('.db-csv-export-ok').click();
      await expect.poll(() => fs.existsSync(ziel), { timeout: 20000 }).toBe(true);
      expect(await hauptLesen(app, () => globalThis.__csvDialogAufrufe)).toBe(1);
      expect(fs.readFileSync(path.join(wurzel, 'Library.md'), 'utf8')).toBe(LIBRARY);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });
});

// --- 4T-002635: Einlesen einer CSV-Datei -------------------------------------------------
//
// **DB-AUS-02:** Handgriff «CSV einlesen…», Öffnen-Dialog des Haupt-Prozesses
// (ersetzt wie der Speichern-Dialog), Vorschau mit einer angenommenen und zwei
// abgewiesenen Zeilen, Bestätigen, Bericht, «Abgewiesene Zeilen sichern…» und
// die Maske des eingelesenen Datensatzes; seit 4T-002636 mit Dezimalkomma und
// deutschem Datum, erkannter Zahlen-Schreibweise und der Zahl umgeschriebener
// Werte. **DB-AUS-03:** Abbrechen in der Vorschau schreibt nichts.

const BUECHER = [
  '---',
  'db-table:',
  '  lastId: 2',
  '  fields:',
  '    - name: Titel',
  '      required: true',
  '    - name: Preis',
  '      type: number',
  '    - name: Erworben',
  '      type: date',
  '  key: Titel',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Größe',
  '| 12.5',
  '| 2026-01-01',
  '|- id="r-00002"',
  '| Zweites',
  '| 3',
  '| 2026-01-02',
  '```',
  '',
].join('\n');

// Zeile 2 wird angelegt, mit zwei umgeschriebenen Werten (7,5 und das Datum);
// Zeile 3 hat ein leeres Pflichtfeld, Zeile 4 einen vergebenen Schlüssel.
const QUELLE = 'Titel;Preis;Erworben\r\nNeues Buch;7,5;05.03.2026\r\n;4;\r\nGröße;9;\r\n';

function baueEinleseBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-ein-'));
  fs.writeFileSync(
    path.join(wurzel, 'Datenbank.md'),
    ['---', 'db-database:', '  name: Bibliothek', '---', '', 'Beschreibung.', ''].join('\n'),
    'utf8',
  );
  fs.writeFileSync(path.join(wurzel, 'Library.md'), BUECHER, 'utf8');
  const ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-quelle-'));
  const quelle = path.join(ablage, 'buecher.csv');
  fs.writeFileSync(quelle, QUELLE, 'utf8');
  return { wurzel, ablage, quelle };
}

// Ersetzt den Öffnen-Dialog im Haupt-Prozess.
async function ersetzeOeffnenDialog(app, ergebnis) {
  await hauptSenden(
    app,
    ({ dialog }, payload) => {
      dialog.showOpenDialog = async () => payload;
    },
    ergebnis,
  );
}

async function warteAufEinlesen(uebersicht) {
  const knopf = uebersicht.locator('.db-overview-import-csv');
  await expect
    .poll(
      async () => {
        if ((await knopf.count()) > 0) return true;
        const neu = uebersicht.locator('.db-overview-refresh');
        if (await neu.isEnabled()) await neu.click();
        return false;
      },
      { timeout: 30000, intervals: [500] },
    )
    .toBe(true);
  return knopf;
}

const EINLESEN = '.db-csv-import-modal';
const MASKE = `${PANE} .pane-system .db-form-page`;

test.describe('DB-AUS-02: CSV-Datei mit abgewiesenen Zeilen einlesen (4T-002635)', () => {
  test('Vorschau, Bestätigen, Bericht, abgewiesene Zeilen sichern, Maske des neuen Datensatzes', async () => {
    const { wurzel, ablage, quelle } = baueEinleseBereich();
    const tabelle = path.join(wurzel, 'Library.md');
    const gesichert = path.join(ablage, 'abgewiesen.csv');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufEinlesen(uebersicht);
      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [quelle] });
      await knopf.click();

      // AK3: Vorschau mit Trennzeichen, Zuordnung und Zahlen; nichts geschrieben.
      const dialog = page.locator(EINLESEN);
      await expect(dialog).toHaveCount(1, { timeout: 20000 });
      await expect(dialog.locator('.db-csv-import-delimiter')).toHaveValue(';');
      await expect(dialog.locator('.db-csv-import-columns li')).toHaveCount(3);
      await expect(dialog.locator('.db-csv-import-created')).toHaveText(
        satz('database.csvImport.preview.create', 1),
      );
      await expect(dialog.locator('.db-csv-import-rejected')).toHaveText(
        satz('database.csvImport.preview.reject', 2),
      );
      // 4T-002636: Dezimalkomma aus der Datei erkannt, zwei Werte würden umgeschrieben.
      await expect(dialog.locator('.db-csv-import-number-format')).toHaveValue('komma');
      await expect(dialog.locator('.db-csv-import-number-origin')).toHaveCount(1);
      await expect(dialog.locator('.db-csv-import-converted')).toHaveText(
        satz('database.csvImport.preview.converted', 2),
      );
      await expect(dialog.locator('.db-csv-import-reasons li')).toHaveCount(2);
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(BUECHER);

      // AK4, AK5: Bestätigen, Bericht mit denselben Zahlen.
      await dialog.locator('.db-csv-import-ok').click();
      const sichern = dialog.locator('.db-csv-import-save-rejected');
      await expect(sichern).toHaveCount(1, { timeout: 20000 });
      // Nach dem Anwenden ist die Lauf-Anzeige fort und die Knöpfe sind frei.
      await expect(dialog.locator('.db-csv-import-busy')).toBeHidden();
      await expect(sichern).toBeEnabled();
      await expect(dialog.locator('.db-csv-import-close')).toBeEnabled();
      await expect(dialog.locator('.db-csv-import-rejected')).toHaveText(
        satz('database.csvImport.done.reject', 2),
      );
      // AK4 von 4T-002636: Der Bericht nennt die Zahl der umgeschriebenen Werte.
      await expect(dialog.locator('.db-csv-import-converted')).toHaveText(
        satz('database.csvImport.done.converted', 2),
      );
      await expect.poll(() => fs.readFileSync(tabelle, 'utf8')).toContain('| Neues Buch');
      const gespeichert = fs.readFileSync(tabelle, 'utf8');
      expect(gespeichert).toContain('| 7.5\n');
      expect(gespeichert).toContain('| 2026-03-05\n');

      // AK5: Die abgewiesenen Zeilen als Datei, mit Zeilennummer und Grund.
      await ersetzeSpeichernDialog(app, { canceled: false, filePath: gesichert });
      await sichern.click();
      await expect.poll(() => fs.existsSync(gesichert), { timeout: 20000 }).toBe(true);
      const zeilen = fs
        .readFileSync(gesichert, 'utf8')
        .replace(/^\uFEFF/, '')
        .split('\r\n');
      expect(zeilen[0].startsWith('Titel;Preis;Erworben;')).toBe(true);
      expect(zeilen[1].startsWith(';4;;3;')).toBe(true);
      expect(zeilen[2].startsWith('Größe;9;;4;')).toBe(true);

      await dialog.locator('.db-csv-import-close').click();
      await expect(dialog).toHaveCount(0);

      // Die Maske des eingelesenen Datensatzes zeigt die Werte der Datei.
      await page.evaluate(
        ({ filePath, recordId }) => {
          document.dispatchEvent(
            new CustomEvent('scg:open-form', { detail: { filePath, recordId } }),
          );
        },
        { filePath: tabelle, recordId: 'r-00003' },
      );
      const maske = page.locator(MASKE);
      await expect(maske.locator('.db-form-edit')).toHaveCount(1, { timeout: 20000 });
      await expect(maske.locator('.db-form-field[data-field="Titel"]')).toContainText('Neues Buch');
      await expect(maske.locator('.db-form-field[data-field="Preis"]')).toContainText('7.5');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });
});

test.describe('DB-AUS-03: Abbrechen in der Vorschau schreibt nichts (4T-002635)', () => {
  test('Vorschau öffnen und abbrechen: Tabelle und Belege unverändert', async () => {
    const { wurzel, ablage, quelle } = baueEinleseBereich();
    const tabelle = path.join(wurzel, 'Library.md');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufEinlesen(uebersicht);
      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [quelle] });
      await knopf.click();
      const dialog = page.locator(EINLESEN);
      await expect(dialog.locator('.db-csv-import-created')).toHaveText(
        satz('database.csvImport.preview.create', 1),
        { timeout: 20000 },
      );
      await dialog.locator('.db-csv-import-cancel').click();
      await expect(dialog).toHaveCount(0);
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(BUECHER);
      expect(fs.existsSync(path.join(wurzel, 'Library.mddl'))).toBe(false);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });
});

// --- 4T-002637: Kennungen übernehmen und Einlesen in die Kartei-Form ---------------------
//
// **DB-AUS-04:** Einlesen in eine Kartei-Tabelle mit gesetztem Haken «Kennungen
// der Datei übernehmen». Zeile 2 trägt die Kennung der vorhandenen Karteikarte
// und wird abgewiesen; Zeile 3 bringt eine neue Kennung und einen Namen mit
// Schrägstrich mit. Vorschau und Bericht nennen die übernommene Kennung und den
// bereinigten Dateinamen; die neue Karteikarte heißt `AC_DC.md` und trägt die
// Kennung aus der Datei im Dateikopf.

const AUTOREN_KARTEI = [
  '---',
  'db-table:',
  '  storage: cards',
  '  lastId: 1',
  '  fields:',
  '    - name: name',
  '    - name: ort',
  '  key: name',
  '---',
  '',
].join('\n');

function baueKarteiBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-kartei-'));
  fs.writeFileSync(
    path.join(wurzel, 'Datenbank.md'),
    ['---', 'db-database:', '  name: Verlag', '---', '', 'Beschreibung.', ''].join('\n'),
    'utf8',
  );
  const ordner = path.join(wurzel, 'Autoren');
  fs.mkdirSync(ordner);
  fs.writeFileSync(path.join(ordner, 'Autoren.md'), AUTOREN_KARTEI, 'utf8');
  fs.writeFileSync(
    path.join(ordner, 'Ada.md'),
    ['---', 'db-record: r-00001', 'name: Ada', 'ort: London', '---', ''].join('\n'),
    'utf8',
  );
  const ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-csv-quelle-'));
  const quelle = path.join(ablage, 'autoren.csv');
  fs.writeFileSync(
    quelle,
    'db-record;name;ort\r\nr-00001;Ada;London\r\nr-00005;AC/DC;Sydney\r\n',
    'utf8',
  );
  return { wurzel, ordner, ablage, quelle };
}

test.describe('DB-AUS-04: Einlesen in die Kartei-Form mit übernommenen Kennungen (4T-002637)', () => {
  test('Haken setzen, Vorschau und Bericht mit Kennung und bereinigtem Namen, neue Karteikarte', async () => {
    const { wurzel, ordner, ablage, quelle } = baueKarteiBereich();
    const neu = path.join(ordner, 'AC_DC.md');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufEinlesen(uebersicht);
      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [quelle] });
      await knopf.click();

      const dialog = page.locator(EINLESEN);
      const haken = dialog.locator('.db-csv-import-take-ids');
      await expect(haken).toHaveCount(1, { timeout: 20000 });
      // In der Vorgabe nicht gesetzt: beide Zeilen bekämen neue Kennungen.
      await expect(haken).not.toBeChecked();
      await expect(dialog.locator('.db-csv-import-ids-taken')).toHaveCount(0);
      await haken.check();

      // Vorschau: die vorhandene Kennung abgewiesen, die neue übernommen, Name bereinigt.
      await expect(dialog.locator('.db-csv-import-ids-taken')).toHaveText(
        satz('database.csvImport.preview.idsTaken', 1),
        { timeout: 20000 },
      );
      await expect(dialog.locator('.db-csv-import-take-ids')).toBeChecked();
      await expect(dialog.locator('.db-csv-import-created')).toHaveText(
        satz('database.csvImport.preview.create', 1),
      );
      await expect(dialog.locator('.db-csv-import-rejected')).toHaveText(
        satz('database.csvImport.preview.reject', 1),
      );
      await expect(dialog.locator('.db-csv-import-names-bereinigt li')).toContainText('AC_DC');
      await expect(dialog.locator('.db-csv-import-reasons li')).toHaveText(gruendeZeile(1, '2'));
      expect(fs.existsSync(neu)).toBe(false);

      // Bericht mit denselben Zahlen; die Karteikarte trägt die Kennung der Datei.
      await dialog.locator('.db-csv-import-ok').click();
      await expect(dialog.locator('.db-csv-import-close')).toHaveCount(1, { timeout: 20000 });
      await expect(dialog.locator('.db-csv-import-ids-taken')).toHaveText(
        satz('database.csvImport.done.idsTaken', 1),
      );
      await expect(dialog.locator('.db-csv-import-names-bereinigt li')).toContainText('AC_DC');
      await expect.poll(() => fs.existsSync(neu), { timeout: 20000 }).toBe(true);
      const karte = fs.readFileSync(neu, 'utf8');
      expect(karte).toContain('db-record: r-00005');
      expect(karte).toContain('name: AC/DC');
      expect(fs.readFileSync(path.join(ordner, 'Autoren.md'), 'utf8')).toContain('lastId: 5');
      await dialog.locator('.db-csv-import-close').click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });
});

// --- 4T-002638: Ablage-Form wechseln mit Verlust-Meldung ---------------------------------
//
// **DB-AUS-05:** Handgriff «Ablage-Form wechseln…» an der Kartei-Tabelle «Autoren»:
// Der Dialog zeigt die Meldung mit der Zahl der Karteikarten und den Zahlen je
// Verlust-Art; «Wechseln» schreibt allein die Angabe der Ablage-Form, die
// Karteikarten bleiben unverändert liegen, die Spalte der Ablage-Form zeigt die
// Tabellen-Form, und die Liste «Änderungen der Definition» nennt den Wechsel.
//
// **DB-AUS-06:** Dieselbe Änderung im Editor: Beim Speichern fragt die Anwendung
// mit derselben Meldung und dem Satz, dass dieser Weg die Belege nicht überträgt;
// «Abbrechen» speichert nicht, «Speichern» schreibt die Datei.

const STORAGE_DIALOG = '.db-storage-switch-modal';

function baueWechselBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ablage-form-'));
  fs.writeFileSync(
    path.join(wurzel, 'Datenbank.md'),
    ['---', 'db-database:', '  name: Verlag', '---', '', 'Beschreibung.', ''].join('\n'),
    'utf8',
  );
  const ordner = path.join(wurzel, 'Autoren');
  fs.mkdirSync(ordner);
  const tabelle = path.join(ordner, 'Autoren.md');
  fs.writeFileSync(tabelle, AUTOREN_KARTEI.replace('lastId: 1', 'lastId: 2'), 'utf8');
  const ada = path.join(ordner, 'Ada.md');
  const adaText = ['---', 'db-record: r-00001', 'name: Ada', 'ort: London', '---', ''];
  fs.writeFileSync(ada, [...adaText, 'Notiz zu Ada.', ''].join('\n'), 'utf8');
  const bob = path.join(ordner, 'Bob.md');
  const bobText = ['---', 'db-record: r-00002', 'name: Bob', 'ort: Rom', '---', ''];
  fs.writeFileSync(bob, bobText.join('\n'), 'utf8');
  return { wurzel, tabelle, ada, bob };
}

// Die Zeile einer Tabelle in der Übersicht, sobald ihr Handgriff steht.
async function warteAufZeile(uebersicht, page, name, knopfKlasse) {
  const zeile = uebersicht
    .locator('tr')
    .filter({ has: page.locator('.db-overview-table-name', { hasText: name }) });
  await expect
    .poll(
      async () => {
        if ((await zeile.locator(knopfKlasse).count()) > 0) return true;
        const neu = uebersicht.locator('.db-overview-refresh');
        if (await neu.isEnabled()) await neu.click();
        return false;
      },
      { timeout: 30000, intervals: [500] },
    )
    .toBe(true);
  return zeile;
}

test.describe('DB-AUS-05: Ablage-Form wechseln mit Verlust-Meldung (4T-002638)', () => {
  test('Meldung mit Zahlen, Wechseln, Spalte der Ablage-Form und Liste «Änderungen der Definition»', async () => {
    const { wurzel, tabelle, ada, bob } = baueWechselBereich();
    const adaVorher = fs.readFileSync(ada, 'utf8');
    const bobVorher = fs.readFileSync(bob, 'utf8');
    const tabelleVorher = fs.readFileSync(tabelle, 'utf8');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const zeile = await warteAufZeile(uebersicht, page, 'Autoren', '.db-overview-storage-switch');
      await expect(zeile.locator('.db-overview-card-count')).toHaveCount(1);
      await zeile.locator('.db-overview-storage-switch').click();

      const dialog = page.locator(STORAGE_DIALOG);
      const wechseln = dialog.locator('.db-storage-switch-ok');
      await expect(wechseln).toBeEnabled({ timeout: 20000 });
      // Meldung: Richtung, zwei Karteikarten, fünf Verlust-Arten, Hinweis auf die
      // Dokument-Historie, Übertrag der Belege und die vier Schritte des Wegs:
      // 1 + 1 + 5 + 1 + 1 + 1 + 4 Zeilen.
      await expect(dialog.locator('.db-storage-switch-message')).toContainText('Autoren');
      const zeilen = await dialog.locator('.db-storage-switch-line').allTextContents();
      expect(zeilen.length).toBe(14);
      expect(zeilen[0]).toContain('2');
      await expect(dialog.locator('.db-storage-switch-export')).toBeEnabled();
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(tabelleVorher);

      await wechseln.click();
      await expect(dialog).toHaveCount(0, { timeout: 20000 });
      await expect
        .poll(() => fs.readFileSync(tabelle, 'utf8'), { timeout: 20000 })
        .toBe(tabelleVorher.replace('storage: cards', 'storage: table'));
      // Keine Datei eines Datensatzes ist verändert.
      expect(fs.readFileSync(ada, 'utf8')).toBe(adaVorher);
      expect(fs.readFileSync(bob, 'utf8')).toBe(bobVorher);

      // Die Übersicht frischt sich auf: Tabellen-Form ohne Zahl der Karteikarten.
      const danach = await warteAufZeile(
        uebersicht,
        page,
        'Autoren',
        '.db-overview-storage-switch',
      );
      await expect(danach.locator('.db-overview-card-count')).toHaveCount(0, { timeout: 20000 });
      await danach.locator('.db-overview-definition-log').click();
      const liste = uebersicht.locator('.db-definition-log');
      await expect(liste.locator('.db-definition-log-table')).toBeVisible({ timeout: 15000 });
      await expect(liste.locator('.db-definition-log-row')).toHaveCount(1);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });

  // Story 4S-001209, AK4: Abbrechen in der Meldung ändert nichts.
  test('Abbrechen in der Meldung: Tabellen-Datei und Ordner unverändert, Liste «Änderungen der Definition» leer', async () => {
    const { wurzel, tabelle } = baueWechselBereich();
    const ordner = path.dirname(tabelle);
    // Jede Datei des Ordners der Tabelle mit ihrem Inhalt, Byte für Byte.
    const abbild = () =>
      Object.fromEntries(
        fs
          .readdirSync(ordner, { recursive: true })
          .map((n) => [n, path.join(ordner, n)])
          .filter(([, p]) => fs.statSync(p).isFile())
          .map(([n, p]) => [n, fs.readFileSync(p).toString('base64')]),
      );
    const vorher = abbild();
    const tabelleVorher = fs.readFileSync(tabelle, 'utf8');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const zeile = await warteAufZeile(uebersicht, page, 'Autoren', '.db-overview-storage-switch');
      await zeile.locator('.db-overview-storage-switch').click();

      // Die Meldung steht vollständig da, bevor abgebrochen wird.
      const dialog = page.locator(STORAGE_DIALOG);
      await expect(dialog.locator('.db-storage-switch-ok')).toBeEnabled({ timeout: 20000 });
      await expect(dialog.locator('.db-storage-switch-message')).toContainText('Autoren');
      await dialog.locator('.db-storage-switch-cancel').click();
      await expect(dialog).toHaveCount(0);

      // Nichts geändert: Tabellen-Datei mit derselben Ablage-Form, Ordner gleich.
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(tabelleVorher);
      expect(tabelleVorher).toContain('storage: cards');
      expect(abbild()).toEqual(vorher);
      // Die Übersicht zeigt weiter die Kartei-Form.
      await expect(zeile.locator('.db-overview-card-count')).toHaveCount(1);
      // Die Liste «Änderungen der Definition» hat keinen Eintrag.
      await zeile.locator('.db-overview-definition-log').click();
      const liste = uebersicht.locator('.db-definition-log');
      await expect(liste.locator('.db-definition-log-none')).toBeVisible({ timeout: 15000 });
      await expect(liste.locator('.db-definition-log-row')).toHaveCount(0);
      expect(abbild()).toEqual(vorher);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});

// Das Meldungs-Fenster des Haupt-Prozesses: schreibt mit und antwortet mit dem
// Knopf, den `antworte` zuletzt gesetzt hat (Muster `datenbank-schema-text.spec.js`).
async function ersetzeMeldungsFenster(app) {
  await hauptSenden(app, ({ dialog }) => {
    globalThis.__ablageFragen = [];
    globalThis.__ablageKnopf = 1;
    dialog.showMessageBox = async (_win, optionen) => {
      const o = optionen || _win || {};
      globalThis.__ablageFragen.push({
        message: o.message || '',
        detail: o.detail || '',
        buttons: o.buttons || [],
      });
      return { response: globalThis.__ablageKnopf };
    };
  });
}

function antworte(app, knopf) {
  return hauptSenden(
    app,
    (_e, k) => {
      globalThis.__ablageKnopf = k;
    },
    knopf,
  );
}

function ablageFragen(app) {
  return hauptLesen(app, () => globalThis.__ablageFragen || []);
}

test.describe('DB-AUS-06: Rückfrage beim Speichern einer geänderten Ablage-Form (4T-002638)', () => {
  test('dieselbe Meldung als Rückfrage; Abbrechen speichert nicht, Speichern schreibt', async () => {
    const { wurzel, tabelle } = baueWechselBereich();
    const vorher = fs.readFileSync(tabelle, 'utf8');
    const { app, page, userData } = await launchApp({ settings: { language: 'de' } });
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      await warteAufZeile(uebersicht, page, 'Autoren', '.db-overview-storage-switch');
      await ersetzeMeldungsFenster(app);

      await oeffneDokumentImFenster(app, page, tabelle);
      await page.locator(SEL.viewBtn('source')).click();
      const stift = page.locator(SEL.btnEdit);
      await expect(stift).toBeVisible();
      if (!(await stift.evaluate((knopf) => knopf.classList.contains('active'))))
        await stift.click();
      await expect(stift).toHaveClass(/\bactive\b/);
      await expect(page.locator(SEL.editorContent0)).toContainText('storage: cards');
      await page
        .locator(`${SEL.editorContent0} .cm-line`, { hasText: 'storage: cards' })
        .first()
        .click();
      await page.keyboard.press('End');
      for (let i = 0; i < 'cards'.length; i++) await page.keyboard.press('Backspace');
      await page.keyboard.insertText('table');

      // «Abbrechen» (zweiter Knopf) speichert nicht.
      await antworte(app, 1);
      await page.keyboard.press('Control+s');
      await expect.poll(async () => (await ablageFragen(app)).length, { timeout: 15000 }).toBe(1);
      const [frage] = await ablageFragen(app);
      expect(frage.message).toBe(
        DE['database.storageSwitch.direction.zuTabelle'].replace('{tabelle}', 'Autoren'),
      );
      expect(frage.detail).toContain(DE['database.storageSwitch.noTransfer']);
      expect(frage.detail).toContain(
        DE['database.storageSwitch.records.other'].replace('{n}', '2'),
      );
      expect(frage.buttons).toEqual([
        DE['database.textChange.weg.speichern'],
        DE['database.textChange.weg.abbrechen'],
      ]);
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(vorher);
      await expect(page.locator(SEL.dirtyTab0).first()).toBeVisible();

      // «Speichern» schreibt die Datei mit der geänderten Angabe.
      await antworte(app, 0);
      await page.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(tabelle, 'utf8'), { timeout: 15000 })
        .toBe(vorher.replace('storage: cards', 'storage: table'));
      expect((await ablageFragen(app)).length).toBe(2);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});

// --- 4T-002675: Mehrdeutige Zahlen beim Einlesen nicht still lesen -----------------------
//
// **DB-AUS-07:** Eine Datei ohne Kennungs-Spalte mit der Zahl `1.234`, die mit
// Dezimalpunkt und mit Dezimalkomma verschieden gelesen wird. Die Vorschau hat
// keine vorbelegte Zahlen-Schreibweise, eine Zeile nennt das Beispiel in beiden
// Lesarten, «Einlesen» ist gesperrt. Nach der Wahl «Dezimalkomma» ist «Einlesen»
// frei, und gespeichert wird 1234. Unabhängig von der Region des Prüf-Rechners,
// weil die Wahl in jeder Region nötig ist.

test.describe('DB-AUS-07: Mehrdeutige Zahl verlangt die Wahl der Zahlen-Schreibweise (4T-002675)', () => {
  test('ohne Wahl gesperrt mit Beispiel-Zeile; nach der Wahl eingelesen mit dem gewählten Wert', async () => {
    const { wurzel, ablage, quelle } = baueEinleseBereich();
    fs.writeFileSync(quelle, 'Titel;Preis\r\nMessbuch;1.234\r\n', 'utf8');
    const tabelle = path.join(wurzel, 'Library.md');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufEinlesen(uebersicht);
      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [quelle] });
      await knopf.click();

      const dialog = page.locator(EINLESEN);
      const wahl = dialog.locator('.db-csv-import-number-format');
      const beispiel = dialog.locator('.db-csv-import-number-ambiguous');
      const einlesen = dialog.locator('.db-csv-import-ok');
      await expect(beispiel).toHaveCount(1, { timeout: 20000 });
      await expect(beispiel).toContainText('1.234');
      await expect(wahl).toHaveValue('');
      await expect(dialog.locator('.db-csv-import-number-origin')).toHaveCount(0);
      await expect(dialog.locator('.db-csv-import-created')).toHaveCount(0);
      await expect(einlesen).toBeDisabled();

      await wahl.selectOption('komma');
      await expect(dialog.locator('.db-csv-import-created')).toHaveText(
        satz('database.csvImport.preview.create', 1),
        { timeout: 20000 },
      );
      await expect(beispiel).toHaveCount(0);
      await expect(wahl).toHaveValue('komma');
      await expect(einlesen).toBeEnabled();
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(BUECHER);

      await einlesen.click();
      await expect(dialog.locator('.db-csv-import-close')).toHaveCount(1, { timeout: 20000 });
      await expect.poll(() => fs.readFileSync(tabelle, 'utf8')).toContain('| Messbuch');
      expect(fs.readFileSync(tabelle, 'utf8')).toContain('| Messbuch\n| 1234\n');
      await dialog.locator('.db-csv-import-close').click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });
});
