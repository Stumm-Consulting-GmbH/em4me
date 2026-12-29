// 4T-002899: Journal-Eigenschaften in einer Datei, die in einem anderen Fenster
// offen ist.
//
// Der Fehler: Das Öffnen eines bestehenden Journal-Eintrags ergänzt fehlende
// Eigenschaften in der Datei. Der Schutz davor sah nur die Reiter des eigenen
// Fensters. Hielt ein ANDERES Fenster denselben Eintrag mit ungespeicherten
// Änderungen, schrieb das Programm unter dessen Stand weg, und das nächste
// Speichern dort fragte «Datei inzwischen geändert»; jede Antwort verlor etwas.
//
// Die Behebung (Weg B): Hält irgendein Fenster den Eintrag mit ungespeicherten
// Änderungen, wird nicht ergänzt. Sonst wird ergänzt, und jedes Fenster, das
// den Eintrag zeigt, lädt still nach.
//
// Der Nachweis braucht die reale Konstellation mit zwei Fenstern derselben
// Anwendung; der Ein-Fenster-Fall trüge das Ergebnis nicht.
//
// Fall 1: Fenster A hält den Eintrag mit einer ungespeicherten Zeile, Fenster B
//         öffnet ihn über das Kommando. Die Datei bleibt, wie sie ist; das
//         Speichern in A fragt nicht, und die Zeile steht danach in der Datei.
// Fall 2: Fenster A hält den Eintrag unverändert, Fenster B öffnet ihn über das
//         Kommando. Die Eigenschaften werden ergänzt, A arbeitet ohne Rückfrage
//         auf dem neuen Stand weiter: Eine danach getippte Zeile landet neben
//         den ergänzten Eigenschaften in der Datei.
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { pressUntil } = require('../helpers/eingabe');
const { fensterGriff, hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');

const ZEIT = { timeout: 15000 };

// Lokales Datum als yyyy-MM-dd (konsistent zum Perioden-Kern).
function isoHeute() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Ein Eintrag aus fremder Hand: ohne jede Journal-Eigenschaft.
const BESTAND = ['---', 'created: 2025-03-09', '---', '', '# Bestand', '', 'Erste Zeile', ''].join(
  '\n',
);

// Bereich mit genau EINEM Tages-Journal: Das Heute-Kommando wählt es dann ohne
// Auswahl-Dialog.
function legeBereichAn() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'pmpp-4t-002899-area-'));
  const journals = {
    journals: [
      {
        id: 'tag',
        name: 'Tag',
        granularity: 'day',
        folderPattern: 'Journal',
        namePattern: '{{date}}',
      },
    ],
  };
  fs.writeFileSync(
    path.join(wurzel, 'Area_Settings.mdda'),
    JSON.stringify({ schemaVersion: 1, settings: { journals } }, null, 2) + '\n',
    'utf8',
  );
  const ziel = path.join(wurzel, 'Journal', `${isoHeute()}.md`);
  fs.mkdirSync(path.dirname(ziel), { recursive: true });
  fs.writeFileSync(ziel, BESTAND, 'utf8');
  return { wurzel, ziel };
}

function legeProfilAn() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pmpp-4t-002899-profile-'));
  fs.writeFileSync(
    path.join(dir, 'config.json'),
    JSON.stringify({ hotkeys: { 'journal.openToday': 'Ctrl+Alt+7' } }),
  );
  return dir;
}

function raeume(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Windows-Handle noch gesperrt: Temp-Rest ist unkritisch */
  }
}

async function bindeBereich(page, wurzel) {
  await expect
    .poll(async () => {
      const ergebnis = await page.evaluate((p) => window.api.openAreaPath(p), wurzel);
      return !!(ergebnis && ergebnis.ok !== false);
    })
    .toBe(true);
}

// Jede Rückfrage des Hauptprozesses mitschreiben. Die Antwort 1 ist beim
// Konflikt-Dialog «Meine Fassung behalten»; erwartet wird, dass keine kommt.
async function schreibeRueckfragenMit(app) {
  await hauptSenden(app, ({ dialog }) => {
    globalThis.__rueckfragen = [];
    dialog.showMessageBox = async (_win, opts) => {
      globalThis.__rueckfragen.push(String((opts && opts.title) || ''));
      return { response: 1 };
    };
  });
}

function rueckfragen(app) {
  return hauptLesen(app, () => globalThis.__rueckfragen || []);
}

// Fenster A: weiteres Fenster derselben Anwendung mit dem Eintrag als Reiter.
async function oeffneFensterMitEintrag(app, von, ziel) {
  const neu = app.waitForEvent('window');
  await von.evaluate((p) => window.api.openNewWindow([{ paths: [p], activeIndex: 0 }], null), ziel);
  const fenster = await neu;
  await fenster.waitForLoadState('domcontentloaded');
  await expect(fenster.locator(SEL.activeTab0)).toContainText(isoHeute(), ZEIT);
  return fenster;
}

// Hinter «Erste Zeile» tippen; der Reiter gilt danach als geändert.
async function tippe(fenster, text) {
  await fenster.locator(SEL.btnEdit).click();
  await expect(fenster.locator(SEL.editorContent0)).toHaveAttribute('contenteditable', 'true');
  const zeile = fenster.locator(`${SEL.editorContent0} .cm-line`, { hasText: 'Erste Zeile' });
  await expect(zeile.first()).toBeVisible(ZEIT);
  await zeile.first().click();
  await fenster.keyboard.press('End');
  await fenster.keyboard.type(text);
  await expect(fenster.locator(SEL.dirtyTab0)).toHaveCount(1);
}

// Fenster B öffnet den heutigen Eintrag über das Kommando. Der Befehl geht
// denselben Weg wie der Menü-Eintrag «Heutiger Journal-Eintrag»: Der
// Hauptprozess schickt `menu:journalToday` an genau dieses Fenster. Das
// Tastenkürzel trug im ersten Lauf der Prüfmaschine nicht (2026-12-21, beide
// Fälle rot beim Öffnen): Der Druck auf das Hauptfenster öffnete nichts,
// vermutlich weil der Fokus nach dem Öffnen bei Fenster A liegt. Gegenstand
// des Falls ist das Ergänzen der Eigenschaften, nicht das Kürzel; das Kürzel
// prüfen die Fälle in journale.spec.js. Der Befehl geht genau einmal hinaus,
// weil ein zweiter Aufruf ein zweites Öffnen wäre.
async function oeffneHeuteIn(app, fenster) {
  const fensterImHaupt = await fensterGriff(app, fenster);
  await hauptSenden(fensterImHaupt, (w) => w.webContents.send('menu:journalToday'));
  await expect(fenster.locator(SEL.activeTab0)).toContainText(isoHeute(), ZEIT);
}

test.describe('4T-002899: Journal-Eigenschaften und ein zweites Fenster', () => {
  test('ungespeichert in Fenster A: Fenster B ergänzt nichts, das Speichern in A fragt nicht', async () => {
    const { wurzel, ziel } = legeBereichAn();
    const userData = legeProfilAn();
    const { app, page } = await launchApp({ userData });
    try {
      await bindeBereich(page, wurzel);
      const fensterA = await oeffneFensterMitEintrag(app, page, ziel);
      await tippe(fensterA, ' aus Fenster A');
      // Der Hauptprozess erfährt den Stand eines Fensters rund 0,3 Sekunden
      // nach der Eingabe; Fenster B kennt ihn nicht selbst.
      await fensterA.waitForTimeout(1500);
      await schreibeRueckfragenMit(app);

      await oeffneHeuteIn(app, page);
      // Zeit für einen Schreibvorgang, den es nicht geben darf.
      await page.waitForTimeout(1500);
      expect(fs.readFileSync(ziel, 'utf8')).toBe(BESTAND);

      await fensterA.bringToFront();
      await fensterA.locator(SEL.editorContent0).click();
      await pressUntil(fensterA, 'Control+s', async () =>
        fs.readFileSync(ziel, 'utf8').includes('Erste Zeile aus Fenster A'),
      );
      await expect(fensterA.locator(SEL.dirtyTab0)).toHaveCount(0);
      const inhalt = fs.readFileSync(ziel, 'utf8');
      expect(inhalt).not.toContain('journal-start-date');
      expect(inhalt).not.toContain('journal: Tag');
      expect(await rueckfragen(app)).toEqual([]);
    } finally {
      await closeApp(app, userData, { force: true });
      raeume(wurzel);
    }
  });

  test('unverändert in Fenster A: Fenster B ergänzt, und A arbeitet auf dem neuen Stand weiter', async () => {
    const { wurzel, ziel } = legeBereichAn();
    const userData = legeProfilAn();
    const heute = isoHeute();
    const { app, page } = await launchApp({ userData });
    try {
      await bindeBereich(page, wurzel);
      const fensterA = await oeffneFensterMitEintrag(app, page, ziel);
      // Fenster A meldet seinen (unveränderten) Stand, bevor B öffnet.
      await fensterA.waitForTimeout(1500);
      await schreibeRueckfragenMit(app);

      await oeffneHeuteIn(app, page);
      await expect
        .poll(() => fs.readFileSync(ziel, 'utf8'), ZEIT)
        .toContain(`journal-start-date: ${heute}`);
      expect(fs.readFileSync(ziel, 'utf8')).toContain('journal: Tag');
      // Fenster A lädt still nach; Zeit dafür, bevor dort getippt wird.
      await fensterA.waitForTimeout(1500);
      await expect(fensterA.locator(SEL.dirtyTab0)).toHaveCount(0);

      await fensterA.bringToFront();
      await tippe(fensterA, ' nach dem Nachladen');
      await pressUntil(fensterA, 'Control+s', async () =>
        fs.readFileSync(ziel, 'utf8').includes('Erste Zeile nach dem Nachladen'),
      );
      const inhalt = fs.readFileSync(ziel, 'utf8');
      // Beides steht in der Datei: die ergänzten Eigenschaften und die Zeile.
      expect(inhalt).toContain(`journal-start-date: ${heute}`);
      expect(inhalt).toContain(`journal-end-date: ${heute}`);
      expect(inhalt).toContain('journal: Tag');
      expect(inhalt).toContain('created: 2025-03-09');
      expect(await rueckfragen(app)).toEqual([]);
    } finally {
      await closeApp(app, userData, { force: true });
      raeume(wurzel);
    }
  });
});
