// 4T-003053 (Bündel 3E-000463): Regressions-Spec zum Abnahme-Befund vom
// 2026-11-23 — Esc beendet die Vorführung in der Referenten-Ansicht auch nach
// einem Klick auf «Weiter» oder «Zurück».
//
// **Warum gegen die echte Anwendung.** Die Ursache lag im Browser: Wird die
// fokussierte Schaltfläche gesperrt (Klick auf «Weiter» bis zur letzten, auf
// «Zurück» bis zur ersten Folie), gibt Chromium den Fokus an das Dokument ab,
// und Esc erreichte die Fläche nicht mehr. jsdom gibt den Fokus nicht ab; die
// Unit-Fälle in test/unit/renderer/presentation-referent.test.js prüfen
// deshalb nur die Übergabe an die Fläche, diese Spec den gemeldeten Ablauf
// (Szenario-Treue, test/README.md). Gemessen am 2026-12-04 im Linux-Container
// vor der Behebung: mitten im Vortrag beendet, an der letzten und der ersten
// Folie nicht (Fokus auf body).
//
// Jeder Fall hält das fokussierte Element nach dem Klick als Anmerkung
// «fokus» fest und prüft danach, ob Esc im Hauptfenster das Publikums-Fenster
// schließt.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, warteAufDateiArgument } = require('../helpers/app');
const { pressUntilVisible } = require('../helpers/eingabe');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const PANE0 = '.pane-group[data-pane="0"]';
const FLAECHE = `${PANE0} .pane-presentation .praesentation-flaeche`;
const ZAEHLER = `${FLAECHE} .praesentation-zaehler`;
const WEITER = `${FLAECHE} .praesentation-weiter`;
const ZURUECK = `${FLAECHE} .praesentation-zurueck`;
const REFERENT = `${FLAECHE} .praesentation-referent`;

const DREI_FOLIEN = [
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
  '---',
  '',
  '## Folie drei',
  '',
];

function machVerzeichnis() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-3053-esc-'));
}

function raeumeAuf(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Temp-Rest ist unkritisch */
  }
}

function istPublikum(seite) {
  return seite.url().includes('publikum.html');
}

function publikumOderNull(app) {
  return app.windows().find((seite) => !seite.isClosed() && istPublikum(seite)) || null;
}

async function sendeAnHauptfenster(app, kanal) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, k) => {
      const win = BrowserWindow.getAllWindows().find(
        (w) => !w.isDestroyed() && !w.webContents.getURL().includes('publikum.html'),
      );
      if (win) win.webContents.send(k);
    },
    kanal,
  );
}

async function starteReferent(app) {
  await expect
    .poll(
      async () => {
        if (publikumOderNull(app)) return true;
        await sendeAnHauptfenster(app, 'menu:presentationPresenter');
        return Boolean(publikumOderNull(app));
      },
      { timeout: 20000 },
    )
    .toBe(true);
  const publikum = publikumOderNull(app);
  await publikum.waitForLoadState('domcontentloaded');
  return publikum;
}

// Beschreibung des fokussierten Elements im Hauptfenster: Tag, Klassen und ob
// es in der Fläche der Präsentation liegt.
function fokusIm(page) {
  return page.evaluate((flaecheKlasse) => {
    const el = document.activeElement;
    if (!el) return 'kein Element';
    const klassen = typeof el.className === 'string' ? el.className : '';
    const inFlaeche = typeof el.closest === 'function' && Boolean(el.closest(flaecheKlasse));
    const gesperrt = 'disabled' in el ? Boolean(el.disabled) : false;
    return `${el.tagName.toLowerCase()}.${klassen.replace(/\s+/g, '.')} inFlaeche=${inFlaeche} gesperrt=${gesperrt}`;
  }, '.praesentation-flaeche');
}

async function messeUndBeende(app, page, publikum, info) {
  const fokus = await fokusIm(page);
  info.annotations.push({ type: 'fokus', description: fokus });
  const zu = publikum.waitForEvent('close', { timeout: 5000 }).then(
    () => true,
    () => false,
  );
  await page.keyboard.press('Escape');
  const geschlossen = await zu;
  info.annotations.push({ type: 'esc-beendet', description: String(geschlossen) });
  if (!geschlossen) await sendeAnHauptfenster(app, 'menu:presentationStop');
  return geschlossen;
}

const LAGEN = [
  { name: 'Klick auf «Weiter» mitten im Vortrag', klicks: [WEITER], zaehler: '2 / 3' },
  { name: 'Klick auf «Weiter» bis zur letzten Folie', klicks: [WEITER, WEITER], zaehler: '3 / 3' },
  { name: 'Klick auf «Zurück» zur ersten Folie', klicks: [WEITER, ZURUECK], zaehler: '1 / 3' },
];

test.describe('4T-003053: Esc in der Referenten-Ansicht nach einem Klick in der Leiste (Abnahme 2026-11-23)', () => {
  for (const lage of LAGEN) {
    test(`${lage.name}: Esc im Hauptfenster beendet die Vorführung`, async () => {
      const dir = machVerzeichnis();
      const datei = path.join(dir, 'Vortrag.md');
      fs.writeFileSync(datei, DREI_FOLIEN.join('\n'), 'utf8');
      const { app, page, userData } = await launchApp({ args: [datei] });
      try {
        await warteAufDateiArgument(page, datei);
        await pressUntilVisible(page, 'Control+8', page.locator(FLAECHE));
        await expect(page.locator(ZAEHLER)).toHaveText('1 / 3');
        const publikum = await starteReferent(app);
        await expect(page.locator(REFERENT)).toBeVisible();
        for (const knopf of lage.klicks) await page.locator(knopf).click();
        await expect(page.locator(ZAEHLER)).toHaveText(lage.zaehler);
        const beendet = await messeUndBeende(app, page, publikum, test.info());
        expect(beendet).toBe(true);
        await expect(page.locator(REFERENT)).toHaveCount(0);
      } finally {
        await closeApp(app, userData, { force: true });
        raeumeAuf(dir);
      }
    });
  }
});
