// 4T-003101 (Epic 3E-000463): Großes Dokument ohne Satzzeichen öffnet ohne
// Ausfall der Anzeige.
//
// Befund der Abnahme 3E-000463/001 vom 2026-12-08: Ein Markdown-Dokument von
// rund 1,3 MB ohne Punkt, Ausrufe- und Fragezeichen öffnete über Datei →
// «Datei öffnen…» nicht; das Fenster blieb leer, und nach rund 45 Sekunden
// meldete das Programm «Anzeige des Fensters ausgefallen». Ursache: Die
// Satzzählung der Wort-Statistik rechnete in Text ohne Satzzeichen
// quadratisch und läuft beim Öffnen im Anzeige-Prozess, vor dem Zeichnen.
//
//   GD-01  Ein Dokument von rund 1,3 MB ohne Satzzeichen, geöffnet über den
//          Menü-Weg «Datei öffnen…», zeigt binnen fester Frist seinen Reiter,
//          seinen Inhalt und die Wort-Statistik; der Anzeige-Prozess bleibt
//          ansprechbar.
//
// Der Öffnen-Dialog ist ein nativer `dialog.showOpenDialog` und per
// Playwright nicht bedienbar; er wird im Hauptprozess gestubbt und liefert den
// Pfad der Prüf-Datei (Muster funktionen/canvas-austausch.spec.js). Der
// Menü-Befehl geht über denselben Kanal `menu:openFile`, den der Menü-Eintrag
// sendet.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const DATEINAME = 'Grosses-Dokument-ohne-Satzzeichen.md';
const ZIEL_BYTES = 1300000;
// Frist für Reiter, Inhalt und Statistik. Am Stand vor der Behebung blockierte
// die Satzzählung den Anzeige-Prozess bei dieser Größe über zwei Minuten.
const FRIST_MS = 30000;

// Prüf-Datei nach dem Muster der Abnahme-Datei: Überschriften, Listen und
// Tafel-Zeilen, kein einziges `.`, `!` oder `?`.
function grossesDokument() {
  const teile = ['# Bericht ohne Satzzeichen', ''];
  let n = 0;
  let laenge = 0;
  while (laenge < ZIEL_BYTES) {
    n += 1;
    const block = [
      `## Abschnitt ${n}`,
      '',
      `- Eintrag ${n} mit mehreren Wörtern und ohne jedes Satzzeichen`,
      `- Zweiter Eintrag ${n} mit Umlauten äöü und Zahlen ${n * 7}`,
      '',
      '| Spalte eins | Spalte zwei | Spalte drei |',
      '|---|---|---|',
      `| Wert ${n} | Wert ${n + 1} | Wert ${n + 2} |`,
      '',
    ].join('\n');
    teile.push(block);
    laenge += Buffer.byteLength(block, 'utf8') + 1;
  }
  return teile.join('\n');
}

function makeFixtureDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-gd-'));
  const datei = path.join(dir, DATEINAME);
  fs.writeFileSync(datei, grossesDokument(), 'utf8');
  return { dir, datei };
}

function cleanupDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Windows-Handle noch gesperrt: Temp-Rest ist unkritisch */
  }
}

async function stubOeffnenDialog(app, pfad) {
  await hauptSenden(
    app,
    ({ dialog }, ziel) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [ziel] });
    },
    pfad,
  );
}

async function sendeMenuKanal(app, kanal) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, name) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win && !win.isDestroyed()) win.webContents.send(name);
    },
    kanal,
  );
}

test.describe('GD-01: großes Dokument ohne Satzzeichen über «Datei öffnen…» (4T-003101)', () => {
  test('Reiter, Inhalt und Wort-Statistik erscheinen binnen der Frist', async () => {
    test.setTimeout(120000);
    const { dir, datei } = makeFixtureDir();
    expect(fs.statSync(datei).size).toBeGreaterThan(ZIEL_BYTES);
    expect(/[.!?]/.test(fs.readFileSync(datei, 'utf8'))).toBe(false);

    const { app, page, userData } = await launchApp();
    try {
      await stubOeffnenDialog(app, datei);
      await sendeMenuKanal(app, 'menu:openFile');

      await expect(page.locator(SEL.activeTab0)).toContainText('Grosses-Dokument', {
        timeout: FRIST_MS,
      });
      // Der Anzeige-Prozess antwortet wieder: ein einfacher Auswerte-Aufruf
      // kommt binnen kurzer Zeit zurück.
      const antwort = await Promise.race([
        page.evaluate(() => 'da'),
        new Promise((resolve) => setTimeout(() => resolve('blockiert'), 5000)),
      ]);
      expect(antwort).toBe('da');
      await expect(page.locator(`${SEL.statusbar} #statusbar-wordcount`)).toBeVisible({
        timeout: FRIST_MS,
      });
      await expect(
        page.locator(`${SEL.statusbar} #statusbar-wordcount .statusbar-wordcount-label`),
      ).not.toHaveText('', { timeout: FRIST_MS });
      // Inhalt sichtbar: die erste Überschrift steht in der aktiven Ansicht.
      await expect(
        page.locator(`${SEL.markdownBody0}, ${SEL.editorContent0}`).first(),
      ).toContainText('Bericht ohne Satzzeichen', { timeout: FRIST_MS });
    } finally {
      await closeApp(app, userData);
      cleanupDir(dir);
    }
  });
});
