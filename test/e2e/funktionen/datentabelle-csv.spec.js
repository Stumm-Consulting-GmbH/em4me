// 4T-002639 (Epic 3E-000268, Story 4S-001210): Ausgeben einer Datentabelle als
// CSV-Datei. Eine eigene Ablaufdatei neben `datentabelle.spec.js`, weil jene am
// Zeilen-Budget steht; Fixture und Kennungs-Schema (DT-…) sind dieselben.
//
// **Warum es diesen Fall geben muss, obwohl die Unit-Fälle grün sind.** Die Kette
// reicht von der Kommando-Palette über die Lage der Schreibmarke im Editor, den
// kleinen Dialog und die Brücke bis zum Kanal `datatable:exportCsv` und in die
// Datei-Schicht; Editor, Palette und Brücke gibt es erst in der laufenden
// Anwendung.
//
// **Sprache:** Das Prüf-Profil steht auf Deutsch (`DEFAULT_TEST_SETTINGS` in
// helpers/app.js); die Palette wird über den deutschen Namen des Kommandos
// gefiltert, alles Übrige an Klassen und am Inhalt der geschriebenen Datei.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');
const { SEL } = require('../helpers/selectors');

const FIXTURE = path.resolve(__dirname, '..', '..', 'fixtures', 'funktionen', 'datentabelle.md');

// Geteilte Ansicht, Bearbeiten bleibt aus: Ausgeben ändert das Dokument nicht.
async function oeffneGeteilt(page) {
  await expect(page.locator(SEL.tabs0).first()).toBeVisible();
  await page.locator(SEL.viewBtn('split')).click();
  const grid = page.locator(SEL.markdownBody0).locator('.perspective-datatable[data-dt-index="0"]');
  await expect(grid.locator('.pdt-grid')).toBeVisible();
}

// **DT-23:** Kommando «Datentabelle als CSV ausgeben…» aus der Kommando-Palette an
// der Datentabelle unter der Schreibmarke, derselbe kleine Dialog wie beim Ausgeben
// einer Datenbank-Tabelle, Speichern-Dialog des Haupt-Prozesses, geschriebene Datei
// ohne die berechnete Spalte. Dazu das Abbrechen im Speichern-Dialog und die
// Meldung außerhalb einer Datentabelle, die weder Dialog noch Speichern-Dialog
// zeigt. Der Speichern-Dialog wird im Haupt-Prozess ersetzt (Muster DB-AUS-01).

const DT_PALETTE = '#command-palette-modal';
const DT_CSV_DIALOG = '.db-csv-export-modal';

async function dtKommandoUeberPalette(page, label) {
  await expect
    .poll(async () => {
      if (await page.locator(DT_PALETTE).isVisible()) return true;
      await page.keyboard.press('Control+k');
      return page.locator(DT_PALETTE).isVisible();
    })
    .toBe(true);
  await page.locator('#command-palette-filter').fill(label);
  await expect(page.locator('.command-palette-item')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator(DT_PALETTE)).toBeHidden();
}

async function dtErsetzeSpeichernDialog(app, ergebnis) {
  await hauptSenden(
    app,
    ({ dialog }, payload) => {
      globalThis.__dtCsvDialogAufrufe = 0;
      dialog.showSaveDialog = async () => {
        globalThis.__dtCsvDialogAufrufe += 1;
        return payload;
      };
    },
    ergebnis,
  );
}

async function dtSchreibmarkeIn(page, text) {
  await page.locator(SEL.editorContent0).locator('.cm-line', { hasText: text }).first().click();
}

test.describe('DT-23: Datentabelle als CSV-Datei ausgeben (4T-002639)', () => {
  test('Kommando an der Datentabelle bis zur Datei; Abbrechen und Meldung außerhalb schreiben nichts', async () => {
    const ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-dt-csv-'));
    const ziel = path.join(ablage, 'datentabelle.csv');
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await oeffneGeteilt(page);
      const dialog = page.locator(DT_CSV_DIALOG);

      // Außerhalb einer Datentabelle: Meldung, kein Dialog, kein Speichern-Dialog.
      await dtErsetzeSpeichernDialog(app, { canceled: true });
      await dtSchreibmarkeIn(page, '# Datentabelle');
      await dtKommandoUeberPalette(page, 'Datentabelle als CSV ausgeben');
      await expect(page.locator('#statusbar-hint')).toHaveClass(/visible/);
      await expect(page.locator('#statusbar-hint')).toHaveClass(/error/);
      await expect(dialog).toHaveCount(0);
      expect(await hauptLesen(app, () => globalThis.__dtCsvDialogAufrufe)).toBe(0);

      // Abbrechen im Speichern-Dialog schreibt nichts.
      await dtSchreibmarkeIn(page, '| Anna');
      await dtKommandoUeberPalette(page, 'Datentabelle als CSV ausgeben');
      await expect(dialog).toHaveCount(1);
      await expect(dialog.locator('.db-csv-export-table')).toHaveCount(0);
      await expect(dialog.locator('.db-csv-export-protect')).toBeChecked();
      await dialog.locator('.db-csv-export-ok').click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => hauptLesen(app, () => globalThis.__dtCsvDialogAufrufe)).toBe(1);
      expect(fs.readdirSync(ablage)).toEqual([]);

      // Ausgeben mit Semikolon: Kopfzeile aus den Spalten-Namen, Rohtext, ohne
      // die berechnete Spalte «Doppelt».
      await dtErsetzeSpeichernDialog(app, { canceled: false, filePath: ziel });
      await dtSchreibmarkeIn(page, '| Bert');
      await dtKommandoUeberPalette(page, 'Datentabelle als CSV ausgeben');
      await expect(dialog).toHaveCount(1);
      await dialog.locator('.db-csv-export-delimiter').selectOption(';');
      await dialog.locator('.db-csv-export-ok').click();
      await expect.poll(() => fs.existsSync(ziel), { timeout: 20000 }).toBe(true);
      expect(fs.readFileSync(ziel, 'utf8')).toBe(
        '\uFEFFName;Betrag;Erledigt\r\nAnna;12.5;x\r\nBert;-3;\r\nCleo;kaputt;x\r\n',
      );
      await expect(page.locator('#statusbar-hint')).toContainText('Doppelt');
      // Ausgeben liest nur: Das Dokument bleibt ungeändert.
      await expect(page.locator(SEL.dirtyTab0)).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
      try {
        fs.rmSync(ablage, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        /* Aufräumen darf den Lauf nicht kippen */
      }
    }
  });
});
