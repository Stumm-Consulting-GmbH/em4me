// 4T-003246 (Epic 3E-000498): Ein Diagramm der Live-Ansicht trägt stets das
// Farbschema der Anwendung, auch neben einer Folie im anderen Schema (LF-01).
//
// **Warum gegen die echte Anwendung.** Die Live-Ansicht und die Folie zeichnen mit
// derselben Mermaid-Bibliothek, und deren Farbschema ist eine einzige Einstellung
// für das ganze Fenster. Ob zwei Zeichen-Aufträge sich diese Einstellung
// gegenseitig verstellen, zeigt nur die echte Bibliothek; die Attrappen-Fälle in
// test/unit/renderer/diagramm-live-farbschema.test.js prüfen allein die Reihenfolge.
//
// Links steht ein Foliensatz im dunklen Theme, rechts ein Dokument mit mehreren
// Diagrammen in «Live», die Anwendung ist hell. Je Runde blättert die Folie weiter
// und der Text rechts bekommt neue Diagramme, beides im selben Augenblick. Jedes
// Bild ist neu, sonst käme es aus dem Zwischenspeicher, und die zwei Seiten
// zeichneten nie gleichzeitig. Danach wechselt das Schema der Anwendung mehrmals.
// Gemessen wird das Schema jedes Bildes an der Knoten-Farbe in seinen Stil-Regeln
// (Mermaid `default` #ECECFF, `dark` #1f2020).
//
// Gegenprobe vom 2026-12-24: Läuft `enqueueMermaidRun` ohne Warteschlange, ist der
// Fall rot; die erste Fassung ohne neue Diagramme je Runde blieb dabei grün.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, warteAufDateiArgument } = require('../helpers/app');
const { pressUntilVisible } = require('../helpers/eingabe');
const { hauptSenden } = require('../helpers/haupt-zugriff');
const { SEL } = require('../helpers/selectors');

const LINKS = '.pane-group[data-pane="0"]';
const RECHTS = '.pane-group[data-pane="1"]';
const FOLIEN_FLAECHE = `${LINKS} .pane-presentation .praesentation-flaeche`;
const FOLIEN_BILD = `${FOLIEN_FLAECHE} .praesentation-folie .mermaid-block svg`;
const LIVE_BILD = `${RECHTS} .cm-live-mermaid svg`;
const ANZAHL = 5;
const RUNDEN = 4;

const zaun = (zeilen) => ['```mermaid', ...zeilen, '```', ''];

const FOLIEN = ['---', 'presentation: true', 'theme: dark', '---', ''].concat(
  ...Array.from({ length: RUNDEN + 1 }, (_, r) => [
    ...(r > 0 ? ['---', ''] : []),
    `# Fluss ${r}`,
    '',
    ...zaun(['flowchart LR', `  X[Folie ${r}] --> Y[Dunkel ${r}]`]),
  ]),
);

const liveText = (runde) =>
  ['Text am Anfang', '']
    .concat(
      ...Array.from({ length: ANZAHL }, (_, i) =>
        zaun(['flowchart LR', `  A${i}[Runde ${runde} Bild ${i}] --> B${i}[Hell ${runde}]`]),
      ),
    )
    .join('\n');

async function sendMenuChannel(app, channel, ...args) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, payload) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win && !win.isDestroyed()) win.webContents.send(payload.channel, ...payload.args);
    },
    { channel, args },
  );
}

// Das Schema jedes Bildes unter dem Selektor, als `light`, `dark` oder `unklar`.
function schemata(page, selektor) {
  return page.locator(selektor).evaluateAll((bilder) =>
    bilder.map((svg) => {
      const stil = Array.from(svg.querySelectorAll('style'))
        .map((s) => s.textContent)
        .join('')
        .toLowerCase();
      const hell = stil.includes('#ececff');
      const dunkel = stil.includes('#1f2020');
      return hell === dunkel ? 'unklar' : hell ? 'light' : 'dark';
    }),
  );
}

// Blättert die Folie weiter und ersetzt den Text der Live-Ansicht im selben
// Durchlauf; die Reihenfolge wechselt je Runde.
async function zeichneBeidseitigNeu(page, runde) {
  await page.evaluate(
    ({ links, rechts, text, folieZuerst }) => {
      let kachel = document.querySelector(`${rechts} .pane-source .cm-content`);
      kachel = kachel.cmTile || kachel.cmView;
      while (kachel.parent) kachel = kachel.parent;
      const view = kachel.view || kachel.rootView.view;
      const weiter = document.querySelector(`${links} .praesentation-weiter`);
      const live = () =>
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          selection: { anchor: 0 },
        });
      if (folieZuerst) weiter.click();
      live();
      if (!folieZuerst) weiter.click();
    },
    { links: LINKS, rechts: RECHTS, text: liveText(runde), folieZuerst: runde % 2 === 0 },
  );
}

async function setzeSchema(page, schema) {
  await page.evaluate((s) => window.api.setThemePref(s), schema);
  await expect(page.locator('html')).toHaveAttribute('data-theme', schema);
}

test.describe('LF-01: Diagramme in «Live» neben einer Folie im anderen Farbschema', () => {
  test('jedes Diagramm in «Live» trägt das Schema der Anwendung, die Folie ihr eigenes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-3246-'));
    const folien = path.join(dir, 'Folien.md');
    const live = path.join(dir, 'Live.md');
    fs.writeFileSync(folien, FOLIEN.join('\n'), 'utf8');
    fs.writeFileSync(live, liveText(0), 'utf8');
    const { app, page, userData } = await launchApp({ args: [folien, live] });
    try {
      await warteAufDateiArgument(page, live);
      await expect(page.locator(SEL.tabs0)).toHaveCount(2);
      await setzeSchema(page, 'light');

      // Das aktive Dokument wandert nach rechts, die Folien bleiben links.
      await page.keyboard.press('Control+Alt+ArrowRight');
      await expect(page.locator(RECHTS)).toBeVisible();
      await sendMenuChannel(app, 'menu:viewChange', 'live');
      await expect(page.locator(LIVE_BILD)).toHaveCount(ANZAHL, { timeout: 15000 });

      await page.locator(`${LINKS} .tab`).first().click();
      await pressUntilVisible(page, 'Control+8', page.locator(FOLIEN_FLAECHE));
      await expect(page.locator(FOLIEN_BILD)).toBeVisible({ timeout: 15000 });
      await expect.poll(() => schemata(page, FOLIEN_BILD)).toEqual(['dark']);
      await expect.poll(() => schemata(page, LIVE_BILD)).toEqual(Array(ANZAHL).fill('light'));

      for (let runde = 1; runde <= RUNDEN; runde++) {
        await zeichneBeidseitigNeu(page, runde);
        // Die Beschriftung belegt, dass die gemessenen Bilder die neuen sind.
        await expect(page.locator(FOLIEN_BILD)).toContainText(`Folie ${runde}`, { timeout: 15000 });
        await expect(page.locator(LIVE_BILD).filter({ hasText: `Runde ${runde}` })).toHaveCount(
          ANZAHL,
          { timeout: 15000 },
        );
        expect(await schemata(page, FOLIEN_BILD)).toEqual(['dark']);
        expect(await schemata(page, LIVE_BILD)).toEqual(Array(ANZAHL).fill('light'));
      }

      // Mehrere Wechsel dicht hintereinander; jeder stößt das Zeichnen in «Live»
      // an, während das vorige noch laufen kann.
      for (const ziel of ['dark', 'light']) {
        const anderes = ziel === 'dark' ? 'light' : 'dark';
        for (const schema of [ziel, anderes, ziel]) await setzeSchema(page, schema);
        await expect
          .poll(() => schemata(page, LIVE_BILD), { timeout: 15000 })
          .toEqual(Array(ANZAHL).fill(ziel));
        await expect.poll(() => schemata(page, FOLIEN_BILD), { timeout: 15000 }).toEqual(['dark']);
        // Nachlauf: Ein verspätetes Bild im fremden Schema käme erst jetzt an.
        await page.waitForTimeout(1500);
        expect(await schemata(page, LIVE_BILD)).toEqual(Array(ANZAHL).fill(ziel));
        expect(await schemata(page, FOLIEN_BILD)).toEqual(['dark']);
      }
    } finally {
      await closeApp(app, userData, { force: true });
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});
