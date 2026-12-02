// 4T-002890 (Epic 3E-000454): Geräte-Berechtigungen der Programmfenster.
//
// Die Regel des Programms (src/main/app/geraete-rechte.js) weist jede
// Berechtigung ab, außer dem Schreiben in die Zwischenablage aus dem obersten
// Rahmen eines eigenen Fensters. Gemessen vor der Behebung (2026-11-26, Linux
// und Windows): Hauptfenster und Publikums-Fenster meldeten alle achtzehn
// abgefragten Rechte als gewährt.
//
// Die Fälle fragen allein den Zustand der Rechte ab und stellen Anfragen, die
// kein Gerät brauchen (Benachrichtigung, Bildschirm-Aufnahme). Kein Fall greift
// auf Kamera, Mikrofon oder Standort zu. Läuft nur in der Prüfmaschine und im
// Linux-Container.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, warteAufDateiArgument } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');

const PANE0 = '.pane-group[data-pane="0"]';
const FLAECHE = `${PANE0} .pane-presentation .praesentation-flaeche`;
const RAHMEN = 'iframe.publikum-folie';
const CODE = 'const geraete = 2890;';

const DOKUMENT = ['# Geräte-Rechte', '', '```js', CODE, '```', ''].join('\n');

const VORTRAG = [
  '---',
  'presentation: true',
  '---',
  '',
  '# Folie eins',
  '',
  '---',
  '',
  '## Folie zwei',
  '',
].join('\n');

// Die Rechte der Messung vor der Behebung, ohne die Zwischenablage zum
// Schreiben: Sie ist im obersten Rahmen von Hauptfenster und Publikums-Fenster
// gewollt (Entscheidung P1). Dass sie den Folien-Rahmen nicht erreicht, prüft
// der zweite Fall eigens (Review Runde 1, Nr. 2).
const RECHTE = [
  'camera',
  'microphone',
  'notifications',
  'geolocation',
  'clipboard-read',
  'midi',
  'background-sync',
  'persistent-storage',
  'screen-wake-lock',
  'idle-detection',
  'window-management',
  'local-fonts',
  'storage-access',
  'display-capture',
  'accelerometer',
  'gyroscope',
  'magnetometer',
];

function machVerzeichnis() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-geraete-'));
  fs.writeFileSync(path.join(dir, 'Dokument.md'), DOKUMENT, 'utf8');
  fs.writeFileSync(path.join(dir, 'Vortrag.md'), VORTRAG, 'utf8');
  return dir;
}

function raeumeAuf(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Windows-Handle noch gesperrt: Temp-Rest ist unkritisch */
  }
}

// Zustand je Recht; eine nicht abfragbare Art zählt nicht als gewährt.
async function gewaehrteRechte(ziel) {
  return ziel.evaluate(async (namen) => {
    const gewaehrt = [];
    for (const name of namen) {
      try {
        const zustand = await navigator.permissions.query({ name });
        if (zustand.state === 'granted') gewaehrt.push(name);
      } catch {
        // Nicht abfragbar: kein Recht.
      }
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      gewaehrt.push('Notification.permission');
    }
    return gewaehrt;
  }, RECHTE);
}

// Zustand eines einzelnen Rechts; eine nicht abfragbare Art meldet sich so.
async function zustandVon(ziel, name) {
  return ziel.evaluate(async (n) => {
    try {
      return (await navigator.permissions.query({ name: n })).state;
    } catch {
      return 'nicht abfragbar';
    }
  }, name);
}

// Anfragen ohne Gerät: Benachrichtigung und Bildschirm-Aufnahme. Die
// Bildschirm-Aufnahme darf weder einen Strom liefern noch hängen bleiben.
async function anfragenOhneGeraet(seite) {
  return seite.evaluate(async () => {
    const benachrichtigung =
      typeof Notification === 'undefined' ? 'fehlt' : await Notification.requestPermission();
    let bildschirm;
    try {
      const strom = await Promise.race([
        navigator.mediaDevices.getDisplayMedia({ video: true }),
        new Promise((aufloesen) => setTimeout(() => aufloesen('haengt'), 5000)),
      ]);
      if (strom === 'haengt') bildschirm = 'haengt';
      else {
        strom.getTracks().forEach((spur) => spur.stop());
        bildschirm = 'strom';
      }
    } catch {
      bildschirm = 'abgewiesen';
    }
    return { benachrichtigung, bildschirm };
  });
}

async function leereZwischenablage(app) {
  await hauptSenden(app, ({ clipboard }) => clipboard.writeText(''));
}

async function zwischenablage(app) {
  return hauptLesen(app, ({ clipboard }) => clipboard.readText());
}

function publikumOderNull(app) {
  return app.windows().find((s) => !s.isClosed() && s.url().includes('publikum.html')) || null;
}

async function sendeKanal(app, kanal) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, p) => {
      const win = BrowserWindow.getAllWindows().find(
        (w) => !w.isDestroyed() && !w.webContents.getURL().includes('publikum.html'),
      );
      if (win) win.webContents.send(p.kanal);
    },
    { kanal },
  );
}

test.describe('Geräte-Rechte der Programmfenster (4T-002890)', () => {
  test('Hauptfenster: keine Rechte gewährt, Anfragen abgewiesen, Kopieren arbeitet', async () => {
    const dir = machVerzeichnis();
    const datei = path.join(dir, 'Dokument.md');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await warteAufDateiArgument(page, datei);
      await expect(page.locator(SEL.markdownBody0)).toBeVisible();

      expect(await gewaehrteRechte(page)).toEqual([]);
      expect(await anfragenOhneGeraet(page)).toEqual({
        benachrichtigung: 'denied',
        bildschirm: 'abgewiesen',
      });

      // Die eine gewährte Art: «Kopieren» am Code-Block legt den Text ab.
      await leereZwischenablage(app);
      const knopf = page.locator(`${SEL.markdownBody0} .code-copy-button`).first();
      await knopf.hover();
      await knopf.click();
      await expect(knopf).toHaveClass(/is-copied/);
      await expect.poll(async () => (await zwischenablage(app)).trimEnd()).toBe(CODE);

      // Nachtrag der Steuerung vom 2026-11-27: Das Lesen der Zwischenablage
      // über den Browser weist die Regel ab, obwohl dort gerade Text liegt. Die
      // Seite hat nach dem Klick den Fokus; ein Abweis wegen fehlenden Fokus
      // wäre kein Beleg für die Regel und zählt deshalb nicht.
      const lesen = await page.evaluate(async () => {
        try {
          const ergebnis = await Promise.race([
            navigator.clipboard.readText().then((t) => ({ gelesen: t })),
            new Promise((aufloesen) => setTimeout(() => aufloesen({ haengt: true }), 5000)),
          ]);
          return ergebnis;
        } catch (err) {
          return { abgewiesen: String((err && err.message) || err) };
        }
      });
      expect(lesen).toHaveProperty('abgewiesen');
      expect(lesen.abgewiesen).not.toMatch(/focus/i);
    } finally {
      await closeApp(app, userData, { force: true });
      raeumeAuf(dir);
    }
  });

  test('Publikums-Fenster und Folien-Rahmen: keine Rechte gewährt', async () => {
    const dir = machVerzeichnis();
    const datei = path.join(dir, 'Vortrag.md');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await warteAufDateiArgument(page, datei);
      await page.keyboard.press('Control+8');
      await expect(page.locator(FLAECHE)).toBeVisible({ timeout: 15000 });
      await expect
        .poll(
          async () => {
            if (publikumOderNull(app)) return true;
            await sendeKanal(app, 'menu:presentationStartWindow');
            return Boolean(publikumOderNull(app));
          },
          { timeout: 20000 },
        )
        .toBe(true);
      const publikum = publikumOderNull(app);
      await publikum.waitForLoadState('domcontentloaded');
      await expect(publikum.frameLocator(RAHMEN).locator('h1, h2').first()).toHaveText(
        'Folie eins',
        { timeout: 10000 },
      );

      expect(await gewaehrteRechte(publikum)).toEqual([]);
      const rahmen = publikum.frames().find((f) => f !== publikum.mainFrame());
      expect(rahmen).toBeTruthy();
      expect(await gewaehrteRechte(rahmen)).toEqual([]);
      // Review Runde 1, Nr. 2: Die eine gewährte Art erreicht den Folien-Rahmen nicht.
      expect(await zustandVon(rahmen, 'clipboard-write')).not.toBe('granted');

      const zu = publikum.waitForEvent('close');
      await publikum.keyboard.down('Escape');
      await zu;
    } finally {
      await closeApp(app, userData, { force: true });
      raeumeAuf(dir);
    }
  });
});
