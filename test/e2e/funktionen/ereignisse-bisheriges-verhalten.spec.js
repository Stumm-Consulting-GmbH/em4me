// 4T-003294 (Epic 3E-000504, Story 4S-001309): E2E-Funktions-Suite — die
// Schalter «Bisheriges Verhalten» der Einstellungs-Seite «Ereignisse»
// (EBV-01 bis EBV-03).
//
// Prüfgegenstand ist, was nur die gestartete Anwendung zeigt: der Weg eines
// Schalters von der Einstellungs-Seite über den Hauptprozess in die offenen
// Dokumente. Die Einstellungs-Seite ist ein Reiter im Dokument-Fenster, und das
// auslösende Fenster übernimmt den Wert schon vor dem Speichern selbst
// (events-legacy-schalter.js). Die Meldung des Hauptprozesses belegt deshalb
// erst ein ZWEITES Fenster, in dem niemand schaltet.
//
// EBV-01: Schalter 1 wirkt in beiden Fenstern ohne Neuladen, und wieder zurück.
// EBV-02: Zehn Schalter in fester Reihenfolge, im frischen Profil alle aus.
// EBV-03: Die Seite verschwindet mit der Erweiterung und kehrt mit ihr zurück.
//
// Rechnung und Seiten-Aufbau prüfen test/unit/events-core.test.js,
// test/unit/events-legacy.test.js und test/unit/renderer/events-settings.test.js.
//
// Zeit-Robustheit: Beginn und Ende liegen fest in der Vergangenheit. Spanne,
// Dauer und Richtung hängen damit nicht vom Tag des Laufs ab; der Abstand bis
// heute wird nur daran erkannt, dass er eine Richtung trägt und nicht die Spanne
// ist.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const {
  launchApp,
  closeApp,
  warteAufDateiArgument,
  oeffneDokumentImFenster,
} = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { oeffneEinstellungsSeite, EINSTELLUNGS_SEITE } = require('../helpers/eingabe');
const {
  NAV_EREIGNISSE,
  oeffneSeiteEreignisse,
  bestaetigeEinstellungen,
} = require('../helpers/ereignisse');
const { EVENTS_LEGACY_SCHALTER } = require('../../../src/shared/events/events-legacy.js');

const NAV_ERWEITERUNGEN = `${EINSTELLUNGS_SEITE} .settings-nav-entry[data-section-id="extensions"]`;
const ALLE_SCHALTER = `${EINSTELLUNGS_SEITE} input[id^="settings-eventsLegacy-"]`;
const SCHALTER_1 = '#settings-eventsLegacy-spanDiff';
const ERWEITERUNG = '#settings-extension-events';

const SPANNE = '92 Jahre, 3 Monate, 3 Wochen, 6 Tage';
const EREIGNIS_BLOCK = [
  '```perspective-events',
  '| 1927-05-17 | 2019-09-13 | Leben | sonstiges | | | | | |',
  '```',
  '',
].join('\n');

async function oeffneBereichErweiterungen(page) {
  await oeffneEinstellungsSeite(page);
  await page.locator(NAV_ERWEITERUNGEN).click();
  await expect(page.locator('#settings-extensions-list')).toBeVisible();
}

function ereignisBlock(page) {
  return page.locator(`${SEL.markdownBody0} .perspective-events`);
}

// Neues Verhalten: Die Zeitdifferenz ist die Spanne, ohne Richtung und ohne
// Dauer-Zusatz in der Ende-Zelle.
async function erwarteSpanne(page) {
  const block = ereignisBlock(page);
  const zeile = block.locator('tr[data-ev-row="0"]');
  await expect(block.locator('th.pev-col-diff')).toHaveText('Differenz zu heute oder zum Ende');
  await expect(zeile.locator('td.pev-diff .pev-diff-line').last()).toHaveText(SPANNE);
  await expect(zeile.locator('td.pev-diff .pev-diff-dir')).toHaveCount(0);
  await expect(zeile.locator('td.pev-end .pev-span')).toHaveCount(0);
}

// Bisheriges Verhalten: Abstand bis heute mit Richtung, die Spanne steht nur
// noch als Dauer in der Ende-Zelle.
async function erwarteAbstandBisHeute(page) {
  const block = ereignisBlock(page);
  const zeile = block.locator('tr[data-ev-row="0"]');
  await expect(block.locator('th.pev-col-diff')).toHaveText('Zeitdifferenz');
  await expect(zeile.locator('td.pev-diff .pev-diff-dir')).toHaveText('vergangen');
  await expect(zeile.locator('td.pev-diff .pev-diff-line').first()).toContainText('Tage');
  await expect(zeile.locator('td.pev-diff')).not.toContainText(SPANNE);
  await expect(zeile.locator('td.pev-end .pev-span')).toHaveText(`Dauer: ${SPANNE}`);
}

test.describe('EBV-01: Schalter 1 wirkt in jedem offenen Fenster ohne Neuladen (4S-001309)', () => {
  test('Spanne, nach dem Einschalten Abstand bis heute samt Dauer, nach dem Ausschalten wieder Spanne', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-ebv01-'));
    const [dokument1, dokument2] = ['Erstes', 'Zweites'].map((name) => {
      const datei = path.join(dir, `${name}.md`);
      fs.writeFileSync(datei, `# ${name}\n\n${EREIGNIS_BLOCK}`, 'utf8');
      return datei;
    });
    const { app, page, userData } = await launchApp({ args: [dokument1] });
    try {
      await warteAufDateiArgument(page, dokument1);
      const neu = app.waitForEvent('window');
      await page.evaluate(() => window.api.openNewWindow([], null));
      const page2 = await neu;
      await oeffneDokumentImFenster(app, page2, dokument2);
      await erwarteSpanne(page);
      await erwarteSpanne(page2);
      // Die Marke überlebt kein Neuladen des zweiten Fensters.
      await page2.evaluate(() => {
        window.__ebvOhneNeuladen = true;
      });

      // Geschaltet wird nur im ersten Fenster.
      await oeffneSeiteEreignisse(page, SCHALTER_1);
      await expect(page.locator(SCHALTER_1)).not.toBeChecked();
      await page.locator(SCHALTER_1).check();
      await bestaetigeEinstellungen(page);
      await erwarteAbstandBisHeute(page2);
      await erwarteAbstandBisHeute(page);

      await oeffneSeiteEreignisse(page, SCHALTER_1);
      await expect(page.locator(SCHALTER_1)).toBeChecked();
      await page.locator(SCHALTER_1).uncheck();
      await bestaetigeEinstellungen(page);
      await erwarteSpanne(page2);
      await erwarteSpanne(page);

      expect(await page2.evaluate(() => window.__ebvOhneNeuladen)).toBe(true);
    } finally {
      await closeApp(app, userData, { force: true });
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
      }
    }
  });
});

test.describe('EBV-02: Abschnitt «Bisheriges Verhalten» im frischen Profil (4S-001309)', () => {
  test('zehn Schalter in der Reihenfolge der geteilten Liste, alle aus', async () => {
    const { app, page, userData } = await launchApp();
    try {
      await oeffneSeiteEreignisse(page, SCHALTER_1);
      await expect(page.locator(`${EINSTELLUNGS_SEITE} h4.settings-export-group-title`)).toHaveText(
        'Bisheriges Verhalten',
      );
      const schalter = page.locator(ALLE_SCHALTER);
      await expect(schalter).toHaveCount(10);
      expect(await schalter.evaluateAll((els) => els.map((el) => el.id))).toEqual(
        EVENTS_LEGACY_SCHALTER.map(({ name }) => `settings-eventsLegacy-${name}`),
      );
      for (const { name } of EVENTS_LEGACY_SCHALTER) {
        const einer = page.locator(`#settings-eventsLegacy-${name}`);
        await expect(einer).toBeVisible();
        await expect(einer).not.toBeChecked();
      }
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('EBV-03: Die Seite «Ereignisse» hängt an ihrer Erweiterung (4S-001309)', () => {
  test('ausgeschaltet fehlt der Eintrag in der Navigation, eingeschaltet steht er wieder da', async () => {
    const { app, page, userData } = await launchApp();
    try {
      await oeffneBereichErweiterungen(page);
      await expect(page.locator(NAV_EREIGNISSE)).toHaveCount(1);
      await page.locator(ERWEITERUNG).uncheck();
      await bestaetigeEinstellungen(page);

      await oeffneBereichErweiterungen(page);
      await expect(page.locator(ERWEITERUNG)).not.toBeChecked();
      await expect(page.locator(NAV_EREIGNISSE)).toHaveCount(0);
      await page.locator(ERWEITERUNG).check();
      await bestaetigeEinstellungen(page);

      await oeffneBereichErweiterungen(page);
      await expect(page.locator(NAV_EREIGNISSE)).toHaveCount(1);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});
