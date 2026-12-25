// 4T-002394 (Epic 3E-000493): Unterstreichung `++Text++` am laufenden Programm.
// Geprueft wird, was der Unit-Fall nicht erreicht: dass die Live-Ansicht und die
// gerenderte Ansicht desselben Dokuments dieselben Stellen unterstreichen.
//
// Die erste Zeile der Fixture ist leer, dort steht die Schreibmarke nach dem
// Oeffnen. Die Live-Ansicht zeigt den Quelltext unter ihr bewusst.
'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const FIXTURE = path.resolve(__dirname, '..', '..', 'fixtures', 'funktionen', 'unterstreichung.md');
const UNTERSTRICHEN = ['Text', 'fett', '(Text)', 'a+b'];

async function ansicht(app, name) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, ziel) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win && !win.isDestroyed()) win.webContents.send('menu:viewChange', ziel);
    },
    name,
  );
}

const linien = (orte) =>
  orte.evaluateAll((els) => els.map((el) => getComputedStyle(el).textDecorationLine));

// «Live» nimmt Auszeichnungs-Zeichen nicht aus dem Text, sondern zeigt sie mit
// der Schriftgroesse null (cm-live-marker-hidden). Gelesen wird deshalb nur, was
// zu sehen ist; toHaveText saehe die verborgenen Zeichen mit.
const sichtbar = (orte) =>
  orte.evaluateAll((els) =>
    els.map((el) => {
      const lauf = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let text = '';
      while (lauf.nextNode()) {
        const groesse = parseFloat(getComputedStyle(lauf.currentNode.parentElement).fontSize);
        if (groesse > 0) text += lauf.currentNode.data;
      }
      return text;
    }),
  );

test.describe('UL-01: Unterstreichung in Live wie in Gerendert', () => {
  test('vier Schreibweisen sind in beiden Ansichten unterstrichen (AK1)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await ansicht(app, 'live');
      const live = page.locator(`${SEL.editorContent0} .cm-live-ins`);
      await expect.poll(() => sichtbar(live)).toEqual(UNTERSTRICHEN);
      expect(await linien(live)).toEqual(UNTERSTRICHEN.map(() => 'underline'));
      // Kein aeusseres Plus-Paar ist zu sehen.
      expect((await sichtbar(page.locator(SEL.editorContent0))).join('')).not.toContain('++');

      await ansicht(app, 'rendered');
      const gerendert = page.locator(`${SEL.markdownBody0} ins`);
      await expect(gerendert).toHaveText(UNTERSTRICHEN);
      expect(await linien(gerendert)).toEqual(UNTERSTRICHEN.map(() => 'underline'));
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});
