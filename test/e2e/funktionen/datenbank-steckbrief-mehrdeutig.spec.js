// 4T-002931 (Story 4S-001267): DB-ROL-04 — mehrere Steckbriefe sperren eine
// geschützte Änderung, im gebauten Ablauf und über den Bedienweg, der den Fehler
// hervorgebracht hat.
//
// **Fall 2 der Aufgabe.** Ein Anwender kopiert den Steckbrief im Panel «Bereich».
// Die Kopie heißt «Datenbank-1.md» und sortiert nach dem Pfad VOR das Original
// («-» steht vor «.»). Bis 4T-002931 galt der erste Steckbrief nach dem Pfad;
// eine Kopie, in der die Vorgabe-Rolle alles darf, hob damit den Schutz der
// Definition auf. Seit 4T-002931 sind die Berechtigungen bei mehr als einem
// Steckbrief nicht bestimmbar, und das Speichern einer geänderten Beschriftung
// wird mit der eigenen Meldung abgewiesen, die beide Steckbriefe nennt.
//
// **Seit 4T-002949 entsteht die Kopie gar nicht erst:** «Kopieren» und «Neue
// Datei aus Vorlage» verlangen für einen Steckbrief das Recht «Definition
// ändern» (Story 4S-001088, AK7). Beide Fälle prüfen deshalb zuerst die
// Abweisung samt ihrer Meldung und legen den zweiten Steckbrief danach über das
// Dateisystem an, wie ein zweites Programm es täte. Der Schutz bei mehreren
// Steckbriefen bleibt nötig, weil dieser Weg offen ist.
//
// **Warum es diesen Fall neben den Unit-Fällen gibt.** Die Unit-Fälle
// (`test/unit/db-steckbrief-mehrdeutig.test.js`) bauen die Index-Sicht von
// Hand. Nur hier zeigt sich, dass die zweite Datei als zweiter
// Steckbrief im echten Index ankommt und die Meldung als Fehler-Dialog des
// Speicherns beim Anwender.
//
// **Fall 3** (zweiter Prüffall): Ein Steckbrief sollte über «Neue Datei aus
// Vorlage» aus einer Vorlage mit offener Vorgabe-Rolle entstehen; derselbe
// Ablauf.
//
// **Sprachfrei geprüft:** Die Meldung wird gegen alle fünf Sprachfassungen des
// Schlüssels `database.schutz.defineSteckbriefMehrdeutig` gemessen, die
// Dateinamen wörtlich.
//
// Der Fehler-Dialog des Speicherns ist per Playwright nicht bedienbar; er wird im
// Haupt-Prozess ersetzt und mitgeschrieben (Muster DB-ROL-03 in
// `datenbank-berechtigung.spec.js`).
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, oeffneDokumentImFenster } = require('../helpers/app');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');
const { SEL } = require('../helpers/selectors');
const { LOCALE_CODES } = require('../../../src/shared/locales.js');

const PANE = '.pane-group[data-pane="0"]';
const SEITE = `${PANE} .pane-system .db-overview-page`;

function inAllenSprachen(key) {
  return LOCALE_CODES.map((code) => require(`../../../src/i18n/${code}.json`)[key]);
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht kippen */
  }
}

// Ein Steckbrief, dessen Vorgabe-Rolle an «Library» nur ändern darf, nicht
// definieren. Mit `offen` darf sie alles.
function steckbriefText(offen) {
  const rollen = offen ? ['    assistant: all'] : ['    assistant:', '      Library: [update]'];
  return [
    '---',
    'db-database:',
    '  name: Bibliothek',
    '  roles:',
    '    librarian: all',
    ...rollen,
    '  defaultRole: assistant',
    '---',
    '',
  ].join('\n');
}

function baueBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-db-steckbriefe-'));
  fs.writeFileSync(path.join(wurzel, 'Datenbank.md'), steckbriefText(false), 'utf8');
  const tabelle = path.join(wurzel, 'Library.md');
  const zeilen = ['---', 'db-table:', '  fields:', '    - name: pages', '      label: Pages'];
  zeilen.push('---', '', '# Library', '', 'Ein Satz im Text.', '');
  fs.writeFileSync(tabelle, zeilen.join('\n'), 'utf8');
  fs.writeFileSync(
    path.join(wurzel, 'Area_Settings.mdda'),
    JSON.stringify({ schemaVersion: 1, settings: { database: { overviewOnOpen: true } } }),
    'utf8',
  );
  return { wurzel, tabelle };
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

// Die Zeile einer Datei im Panel «Bereich», exakt nach ihrer Beschriftung ohne
// Endung (Muster BP-09 in `bereichs-panel.spec.js`).
function dateiZeile(section, beschriftung) {
  return section.locator('.area-file-row', { hasText: new RegExp(`^${beschriftung}$`) });
}

// Die Dateinamen im Hinweis «mehrere Steckbriefe» der Übersicht, leer ohne ihn.
async function steckbriefeImHinweis(page) {
  const u = await page.evaluate(() => window.api.databaseOverview({}));
  const hinweis = ((u && u.hints) || []).find((h) => h.code === 'duplicateDatabase');
  return hinweis && Array.isArray(hinweis.expected) ? hinweis.expected : [];
}

// Der Hinweis der Statusleiste nennt die fehlende Erlaubnis an der neuen Datei
// mit Rolle und Tabelle (4T-002949).
async function erwarteAbweisung(page) {
  const hinweis = page.locator('#statusbar-hint');
  await expect
    .poll(async () => inEinerSprache(await hinweis.innerText(), 'database.neu.defineSteckbrief'), {
      timeout: 15000,
    })
    .toBe(true);
  await expect(hinweis).toContainText('«assistant»');
  await expect(hinweis).toContainText('«Library»');
}

// Der Fehler-Dialog des Speicherns, ersetzt und mitgeschrieben.
async function fangeMeldungen(app) {
  await hauptSenden(app, ({ dialog }) => {
    globalThis.__steckbriefMeldungen = [];
    dialog.showMessageBox = async (_win, optionen) => {
      const o = optionen || _win || {};
      globalThis.__steckbriefMeldungen.push(`${o.message || ''}\n${o.detail || ''}`);
      return { response: 0 };
    };
  });
}

function meldungen(app) {
  return hauptLesen(app, () => globalThis.__steckbriefMeldungen || []);
}

// Ans Ende einer Zeile des Editors springen, die den Text enthält.
async function zeilenEnde(page, text) {
  await page.locator(`${SEL.editorContent0} .cm-line`, { hasText: text }).first().click();
  await page.keyboard.press('End');
}

// Trägt die Meldung den Wortlaut einer Sprachfassung des Schlüssels? Gemessen
// wird jedes feste Stück zwischen den Platzhaltern, nicht nur der Anfang: Die
// vier Sätze zu mehreren Steckbriefen beginnen gleich und unterscheiden sich
// erst hinter der Liste der Dateinamen.
function inEinerSprache(satz, key) {
  return inAllenSprachen(key).some((vorlage) =>
    vorlage
      .split(/\{[^}]+\}/)
      .map((teil) => teil.trim())
      .filter((teil) => teil !== '')
      .every((teil) => satz.includes(teil)),
  );
}

test.describe('DB-ROL-04: mehrere Steckbriefe sperren den Schutz der Definition (4T-002931)', () => {
  test('Kopieren des Steckbriefs wird abgewiesen, eine Kopie mit offener Vorgabe-Rolle hebt den Schutz nicht auf', async () => {
    const { wurzel, tabelle } = baueBereich();
    const vorher = fs.readFileSync(tabelle, 'utf8');
    const kopie = path.join(wurzel, 'Datenbank-1.md');
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      await expect(page.locator(SEITE)).toBeVisible({ timeout: 20000 });

      // Fall 2: den Steckbrief im Panel «Bereich» kopieren. Die Vorgabe-Rolle
      // darf nicht definieren, also entsteht keine Datei.
      const section = page.locator(`${PANE} .sidebar-area`);
      await expect(section).toBeVisible();
      await dateiZeile(section, 'Datenbank').click({ button: 'right' });
      const menu = page.locator('#context-menu');
      await menu.locator('[data-menu-id="area-file-copy"]').click();
      await erwarteAbweisung(page);
      expect(fs.existsSync(kopie)).toBe(false);

      // Die Kopie legt ein zweites Programm an, und in ihr darf die
      // Vorgabe-Rolle alles.
      fs.writeFileSync(kopie, steckbriefText(true), 'utf8');

      // Der Index kennt beide Steckbriefe, die Kopie zuerst nach dem Pfad.
      await expect
        .poll(() => steckbriefeImHinweis(page), { timeout: 20000 })
        .toEqual(['Datenbank-1.md', 'Datenbank.md']);

      await oeffneDokumentImFenster(app, page, tabelle);
      await page.locator(SEL.viewBtn('source')).click();
      await page.locator(SEL.btnEdit).click();
      await expect(page.locator(SEL.editorContent0)).toHaveAttribute('contenteditable', 'true');
      await expect(page.locator(SEL.editorContent0)).toContainText('label: Pages');
      await fangeMeldungen(app);

      // Als Vorgabe-Rolle ohne `define` die Beschriftung ändern und speichern.
      await zeilenEnde(page, 'label: Pages');
      await page.keyboard.type(' total');
      await page.keyboard.press('Control+s');
      await expect.poll(async () => (await meldungen(app)).length, { timeout: 15000 }).toBe(1);
      const satz = (await meldungen(app))[0];
      expect(inEinerSprache(satz, 'database.schutz.defineSteckbriefMehrdeutig')).toBe(true);
      expect(satz).toContain('Datenbank-1.md');
      expect(satz).toContain('Datenbank.md');
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(vorher);
      await expect(page.locator(SEL.editorContent0)).toContainText('label: Pages total');
      await expect(page.locator(SEL.dirtyTab0).first()).toBeVisible();

      // AK5: Die Kopie entfernen; danach gilt wieder der eine Steckbrief, und die
      // Abweisung nennt die Vorgabe-Rolle ohne `define`.
      fs.rmSync(kopie, { force: true });
      await expect.poll(() => steckbriefeImHinweis(page), { timeout: 20000 }).toEqual([]);
      await page.keyboard.press('Control+s');
      await expect.poll(async () => (await meldungen(app)).length, { timeout: 15000 }).toBe(2);
      const zweiter = (await meldungen(app))[1];
      expect(inEinerSprache(zweiter, 'database.schutz.defineSteckbriefMehrdeutig')).toBe(false);
      expect(zweiter).toContain('«assistant»');
      expect(zweiter).toContain('«Library»');
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(vorher);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });

  // Fall 3 der Aufgabe: Der Weg «Neue Datei aus Vorlage» schrieb eine Datei mit
  // Steckbrief-Inhalt ohne jede Prüfung (`templates:createFile`); seit
  // 4T-002949 weist er sie ohne «Definition ändern» ab. Die Vorlage
  // liegt im globalen Vorlagen-Ordner, das Ziel ist die Bereichs-Wurzel, weil
  // die Übersicht der Datenbank als Systemseite aktiv ist. «A Datenbank.md»
  // sortiert nach dem Pfad vor das Original.
  test('ein Steckbrief aus einer Vorlage wird abgewiesen, dieselbe Datei hebt den Schutz nicht auf', async () => {
    const { wurzel, tabelle } = baueBereich();
    const vorher = fs.readFileSync(tabelle, 'utf8');
    const vorlagen = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-db-vorlagen-'));
    fs.writeFileSync(path.join(vorlagen, 'Steckbrief.md'), steckbriefText(true), 'utf8');
    const neu = path.join(wurzel, 'A Datenbank.md');
    // Vorlagen-Ordner und Kürzel des Kommandos im Profil (Muster VL-01 in
    // `vorlagen.spec.js`).
    const settings = {
      language: 'de',
      templates: { folder: vorlagen },
      hotkeys: { 'file.newFromTemplate': 'Ctrl+Alt+9' },
    };
    const { page, app, userData } = await launchApp({ settings });
    try {
      await bindeBereich(page, wurzel);
      await expect(page.locator(SEITE)).toBeVisible({ timeout: 20000 });

      // Kürzel drücken, bis die Auswahl offen ist (Muster `openPickerViaHotkey`).
      const auswahl = page.locator('#template-picker-modal');
      await expect
        .poll(async () => {
          if (!(await auswahl.isVisible())) await page.keyboard.press('Control+Alt+9');
          return auswahl.isVisible();
        })
        .toBe(true);
      await page.locator('#template-picker-list button', { hasText: 'Steckbrief' }).click();
      await expect(page.locator('#name-input-modal')).toBeVisible();
      await page.locator('#name-input-field').fill('A Datenbank');
      await page.locator('#btn-name-input-ok').click();
      await erwarteAbweisung(page);
      expect(fs.existsSync(neu)).toBe(false);

      // Dieselbe Datei legt ein zweites Programm an.
      fs.writeFileSync(neu, steckbriefText(true), 'utf8');

      // Der Index kennt beide Steckbriefe, die angelegte Datei zuerst.
      await expect
        .poll(() => steckbriefeImHinweis(page), { timeout: 20000 })
        .toEqual(['A Datenbank.md', 'Datenbank.md']);

      await oeffneDokumentImFenster(app, page, tabelle);
      await page.locator(SEL.viewBtn('source')).click();
      await page.locator(SEL.btnEdit).click();
      await expect(page.locator(SEL.editorContent0)).toHaveAttribute('contenteditable', 'true');
      await expect(page.locator(SEL.editorContent0)).toContainText('label: Pages');
      await fangeMeldungen(app);

      await zeilenEnde(page, 'label: Pages');
      await page.keyboard.type(' total');
      await page.keyboard.press('Control+s');
      await expect.poll(async () => (await meldungen(app)).length, { timeout: 15000 }).toBe(1);
      const satz = (await meldungen(app))[0];
      expect(inEinerSprache(satz, 'database.schutz.defineSteckbriefMehrdeutig')).toBe(true);
      expect(satz).toContain('A Datenbank.md');
      expect(satz).toContain('Datenbank.md');
      expect(fs.readFileSync(tabelle, 'utf8')).toBe(vorher);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(vorlagen);
    }
  });
});
