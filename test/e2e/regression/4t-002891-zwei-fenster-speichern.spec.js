// 4T-002891 (Epic 3E-000454): Dasselbe Dokument ist in zwei Fenstern offen,
// eines speichert.
//
// Befund vom 2026-11-15, am 2026-11-26 im Container nachgemessen: Das andere
// Fenster erfuhr vom Speichern nichts. Ein ungeändertes zeigte weiter den alten
// Stand, ein geändertes blieb ohne Hinweis ungespeichert, und der
// Hauptprozess kannte für das Dokument keinen ungespeicherten Stand mehr; die
// Aufgaben-Abfrage las bis zum nächsten Tastendruck im anderen Fenster die
// Platte.
//
// Entscheidung des Auftraggebers «102 A» (Option F1): Die Ausblendung des
// eigenen Speicherns gilt nur für das speichernde Fenster. Die anderen
// Fenster gehen den Weg einer fremden Änderung, mit dem Satz «Die Datei wurde
// in einem anderen Fenster gespeichert …» im Konflikt-Dialog.
//
//   ZF-01  Das andere Fenster ist ungeändert: Es lädt still nach, ohne
//          Dialog; das speichernde Fenster meldet sich nicht selbst.
//   ZF-02  Das andere Fenster ist geändert: Es fragt sofort, mit dem neuen
//          Satz, und nur dieses Fenster fragt. Nach «Eigene Version behalten»
//          bleibt sein Stand ungespeichert, und die Aufgaben-Abfrage eines
//          dritten Fensters liest ihn (AK2), nicht die Platte.
//
// Der Konflikt-Dialog ist ein nativer `dialog.showMessageBox` und per
// Playwright nicht bedienbar; er wird im Hauptprozess gestubbt, und jeder
// Aufruf wird mit Satz und Fenster festgehalten (Muster
// regression/4t-0945-b12.spec.js). Zwei Fenster derselben Anwendung nach dem
// Muster funktionen/rueckschreib-beobachtung.spec.js. Fixture-Termine im Jahr
// 2099 (Stabilitätsregel 9).
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');

// Die Test-Anwendung läuft deutsch (Vorgabe in helpers/app.js); der erwartete
// Satz kommt aus dem Sprach-Fragment, nicht als zweite Abschrift.
const SAETZE = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '..', '..', '..', 'src', 'i18n', 'fragments', 'de', 'document.json'),
    'utf8',
  ),
);
const SATZ_ANDERES_FENSTER = SAETZE['save.conflictMessageOtherWindow'];

const DUE = '\u{1F4C5}'; // Kalender-Symbol (fälliger Termin)
const QUERY_FENCE = ['```perspective-query', 'LIST TASKS', '```'].join('\n');
const GAMMA = `- [ ] Gamma ${DUE} 2099-03-03`;
const DELTA = `- [ ] Delta ${DUE} 2099-04-04`;

function aufgabenContent() {
  return [
    '# Aufgaben',
    '',
    `- [ ] Alpha ${DUE} 2099-01-01`,
    `- [ ] Beta ${DUE} 2099-02-02`,
    '',
  ].join('\n');
}

function makeFixtureDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-zf-'));
  fs.writeFileSync(path.join(dir, 'Uebersicht.md'), `# Uebersicht\n\n${QUERY_FENCE}\n`, 'utf8');
  fs.writeFileSync(path.join(dir, 'Aufgaben.md'), aufgabenContent(), 'utf8');
  return dir;
}

function cleanupDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Windows-Handle noch gesperrt: Temp-Rest ist unkritisch */
  }
}

// Konflikt-Dialog im Hauptprozess stubben: antwortet fest (0 = 'Vom
// Datenträger neu laden', 1 = 'Eigene Version behalten') und hält je Aufruf
// den Satz und die Kennung des fragenden Fensters fest.
async function stubKonfliktDialog(app, antwort) {
  await hauptSenden(
    app,
    ({ dialog }, response) => {
      globalThis.__zfDialoge = [];
      dialog.showMessageBox = async (a, b) => {
        const opts = b || a || {};
        const fenster = b && a && a.webContents ? a.webContents.id : null;
        globalThis.__zfDialoge.push({ message: opts.message || '', fenster });
        return { response };
      };
    },
    antwort,
  );
}

function dialoge(app) {
  return hauptLesen(app, () => globalThis.__zfDialoge || []);
}

// Kennungen der Fenster in der Reihenfolge ihres Entstehens.
function fensterKennungen(app) {
  return hauptLesen(app, ({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .map((w) => w.webContents.id)
      .sort((a, b) => a - b),
  );
}

// Datei in das JÜNGSTE Fenster reichen, genau einmal und erst nach dem
// Init-Ende (Begründung in funktionen/rueckschreib-beobachtung.spec.js).
async function oeffneImJuengstenFenster(app, seite, datei) {
  await seite.waitForFunction(() => document.body.dataset.rendererReady === '1', undefined, {
    timeout: 20000,
  });
  await hauptSenden(
    app,
    ({ BrowserWindow }, f) => {
      const wins = BrowserWindow.getAllWindows();
      wins.sort((a, b) => a.webContents.id - b.webContents.id);
      const win = wins[wins.length - 1];
      if (win && !win.isDestroyed()) win.webContents.send('file:openExternal', [f]);
    },
    datei,
  );
  await expect(seite.locator(SEL.tabs0)).toHaveCount(1, { timeout: 20000 });
}

// Weiteres Fenster derselben Anwendung, mit der Datei als Reiter.
async function weiteresFensterMitDatei(app, page, datei) {
  const neuesFenster = app.waitForEvent('window');
  await page.evaluate(() => window.api.openNewWindow([], null));
  const seite = await neuesFenster;
  await seite.waitForLoadState('domcontentloaded');
  await oeffneImJuengstenFenster(app, seite, datei);
  return seite;
}

// Im aktiven Reiter eines Fensters eine Zeile am Dateiende tippen
// (Quelltext-Ansicht mit eingeschaltetem Bearbeiten). Die Fixture endet mit
// einem Umbruch, die Zeile entsteht also als eigene letzte Zeile.
async function pufferAendern(seite, text) {
  await seite.locator(SEL.viewBtn('source')).click();
  await seite.locator(SEL.btnEdit).click();
  await expect(seite.locator(SEL.editorContent0)).toHaveAttribute('contenteditable', 'true');
  await seite.locator(`${SEL.editorContent0} .cm-line`).last().click();
  await seite.keyboard.press('Control+End');
  await seite.keyboard.type(text);
  await expect(seite.locator(SEL.dirtyTab0)).toHaveCount(1);
}

// Trefferliste der Abfrage-Ansicht; Anker: beide Aufgaben der Platte stehen.
async function warteAufTrefferliste(page) {
  const taskList = page.locator(`${SEL.markdownBody0} .perspective-query-tasks`);
  await expect(page.locator(SEL.markdownBody0)).toBeVisible();
  await expect(taskList).toBeVisible({ timeout: 15000 });
  await expect(taskList.locator('.perspective-query-task-desc')).toHaveCount(2, {
    timeout: 15000,
  });
  return taskList;
}

function trefferZeile(wurzel, beschreibung) {
  return wurzel.locator('.perspective-query-task').filter({ hasText: beschreibung });
}

test.describe('ZF: Speichern in einem von zwei Fenstern derselben Datei (4T-002891)', () => {
  test('ZF-01 ein ungeändertes anderes Fenster lädt still nach, das speichernde meldet sich nicht', async () => {
    const dir = makeFixtureDir();
    const aufgaben = path.join(dir, 'Aufgaben.md');
    const { app, page, userData } = await launchApp({ args: [aufgaben] });
    try {
      await expect(page.locator(SEL.tabs0)).toHaveCount(1, { timeout: 15000 });
      const page2 = await weiteresFensterMitDatei(app, page, aufgaben);
      await expect(page2.locator(SEL.markdownBody0)).toContainText('Beta', { timeout: 15000 });
      await expect(page2.locator(SEL.dirtyTab0)).toHaveCount(0);
      await stubKonfliktDialog(app, 1);

      // Fenster 1 ändert und speichert.
      await pufferAendern(page, GAMMA);
      await page.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(aufgaben, 'utf8'), { timeout: 15000 })
        .toContain('Gamma');
      await expect(page.locator(SEL.dirtyTab0)).toHaveCount(0, { timeout: 15000 });

      // Fenster 2 zeigt den gespeicherten Stand, ohne zu fragen, und bleibt
      // sauber. Vor der Behebung stand dort weiter der alte Stand.
      await expect(page2.locator(SEL.markdownBody0)).toContainText('Gamma', { timeout: 15000 });
      await expect(page2.locator(SEL.dirtyTab0)).toHaveCount(0);
      // Kein Dialog, weder im anderen noch im speichernden Fenster. Gemessen,
      // nachdem das andere Fenster nachgeladen hat, die Meldung also durch ist.
      expect(await dialoge(app)).toEqual([]);
    } finally {
      await closeApp(app, userData, { force: true });
      cleanupDir(dir);
    }
  });

  test('ZF-02 ein geändertes anderes Fenster fragt sofort mit dem neuen Satz, sein Stand bleibt maßgeblich', async () => {
    const dir = makeFixtureDir();
    const uebersicht = path.join(dir, 'Uebersicht.md');
    const aufgaben = path.join(dir, 'Aufgaben.md');
    const { app, page, userData } = await launchApp({ args: [uebersicht] });
    try {
      // Fenster 1 zeigt die Aufgaben-Abfrage, Fenster 2 und 3 halten
      // Aufgaben.md mit je einer ungespeicherten Zeile.
      const taskList = await warteAufTrefferliste(page);
      const page2 = await weiteresFensterMitDatei(app, page, aufgaben);
      await pufferAendern(page2, GAMMA);
      await expect(trefferZeile(taskList, 'Gamma')).toHaveAttribute('data-task-text', GAMMA, {
        timeout: 15000,
      });
      const page3 = await weiteresFensterMitDatei(app, page, aufgaben);
      await pufferAendern(page3, DELTA);
      // Der Hauptprozess kennt den zuletzt gemeldeten Stand: den von Fenster 3.
      await expect(trefferZeile(taskList, 'Delta')).toHaveAttribute('data-task-text', DELTA, {
        timeout: 15000,
      });
      await expect(trefferZeile(taskList, 'Gamma')).toHaveCount(0);
      const [, fenster2, fenster3] = await fensterKennungen(app);
      await stubKonfliktDialog(app, 1); // 'Eigene Version behalten'

      // Fenster 3 speichert.
      await page3.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(aufgaben, 'utf8'), { timeout: 15000 })
        .toContain('Delta');
      await expect(page3.locator(SEL.dirtyTab0)).toHaveCount(0, { timeout: 15000 });

      // Fenster 2 fragt sofort, mit dem Satz «in einem anderen Fenster
      // gespeichert»; vor der Behebung kam keine Frage.
      await expect.poll(async () => (await dialoge(app)).length, { timeout: 15000 }).toBe(1);
      const [frage] = await dialoge(app);
      expect(frage.message).toBe(SATZ_ANDERES_FENSTER);
      expect(frage.fenster).toBe(fenster2);
      expect(frage.fenster).not.toBe(fenster3);

      // Nach «Eigene Version behalten» bleibt Fenster 2 ungespeichert mit
      // seiner Zeile ...
      await expect(page2.locator(SEL.dirtyTab0)).toHaveCount(1);
      await expect(page2.locator(SEL.editorContent0)).toContainText('Gamma');
      // ... und die Abfrage liest seinen ungespeicherten Stand statt der
      // Platte (AK2): Gamma steht, Delta nicht. Vor der Behebung las sie die
      // Platte, also Delta ohne Gamma.
      await expect(trefferZeile(taskList, 'Gamma')).toHaveAttribute('data-task-text', GAMMA, {
        timeout: 15000,
      });
      await expect(trefferZeile(taskList, 'Delta')).toHaveCount(0);

      // Das speichernde Fenster hat sich nicht selbst gemeldet: Es bleibt bei
      // genau einer Frage.
      expect((await dialoge(app)).length).toBe(1);
    } finally {
      await closeApp(app, userData, { force: true });
      cleanupDir(dir);
    }
  });
});
