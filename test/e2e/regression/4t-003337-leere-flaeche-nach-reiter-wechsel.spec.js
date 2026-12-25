// Befund der Abnahme 3E-000493/001 vom 2026-12-21: Nach dem Wechsel zu einem
// anderen Reiter und zurück zeigt der Textbereich eines gerollten Dokuments in
// «Quellcode», «Geteilt» und «Live» leere Flächen oder ist ganz leer, bis der
// Anwender rollt.
//
// **Was der Fall tut.** Er spielt die Handgriffe der Abnahme nach: zwei
// Dokumente in einer Spalte, Inhaltsverzeichnis eingeblendet, Bildlauf mit dem
// Mausrad, ein Kapitel über das Dreieck zu- und wieder aufklappen, Reiter
// wechseln und zurück. Nach jeder Rückkehr müssen im sichtbaren Ausschnitt des
// Editors Zeilen mit Text stehen, ohne dass gerollt wird.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const BAUM = '.pane-group[data-pane="0"] .outline-tree';
const EINTRAG = `${BAUM} .outline-entry`;
const QUELLE = '.pane-group[data-pane="0"] .pane-source';
const SCROLLER = `${QUELLE} .cm-scroller`;

const absaetze = (wort, n) => Array.from({ length: n }, (_, i) => `${wort}, Absatz ${i + 1}.\n`);
const ERSTES = [
  '# Titel\n',
  ...absaetze('Titel', 40),
  '## Kapitel A\n',
  ...absaetze('Kapitel A', 40),
  '### Abschnitt A1\n',
  ...absaetze('Abschnitt A1', 40),
  '## Kapitel B\n',
  ...absaetze('Kapitel B', 40),
].join('\n');
const ZWEITES = ['# Zweites\n', ...absaetze('Zweites', 5)].join('\n');

async function ansicht(app, modus) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, m) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win && !win.isDestroyed()) win.webContents.send('menu:viewChange', m);
    },
    modus,
  );
}

// Zahl der Zeilen mit Text, die im sichtbaren Ausschnitt des Editors stehen,
// nachdem vier Bildschirm-Takte vergangen sind; dazu der Bildlauf.
async function sichtbareZeilen(page) {
  return page.evaluate(
    (S) =>
      new Promise((fertig) => {
        let n = 0;
        const takt = () => {
          if (++n < 4) return requestAnimationFrame(takt);
          const sc = document.querySelector(S);
          if (!sc) return fertig({ zeilen: -1, scrollTop: -1, hoehe: -1 });
          const r = sc.getBoundingClientRect();
          const zeilen = [...sc.querySelectorAll('.cm-line')].filter((el) => {
            const z = el.getBoundingClientRect();
            return z.bottom > r.top + 1 && z.top < r.bottom - 1 && el.textContent.trim() !== '';
          }).length;
          fertig({ zeilen, scrollTop: Math.round(sc.scrollTop), hoehe: sc.scrollHeight });
        };
        requestAnimationFrame(takt);
      }),
    SCROLLER,
  );
}

test.describe('Abnahme 3E-000493/001: keine leere Fläche nach dem Reiter-Wechsel', () => {
  for (const modus of ['source', 'split', 'live']) {
    test(`in «${modus}»`, async () => {
      test.setTimeout(120000);
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-leer-'));
      const eins = path.join(dir, 'Erstes.md');
      const zwei = path.join(dir, 'Zweites.md');
      fs.writeFileSync(eins, ERSTES, 'utf8');
      fs.writeFileSync(zwei, ZWEITES, 'utf8');
      const { app, page, userData } = await launchApp({ args: [eins, zwei] });
      const reiter = (name) => page.locator(SEL.tabs0).filter({ hasText: name });
      const dreieck = (text) =>
        page.locator(EINTRAG).filter({ hasText: text }).first().locator('.outline-fold');
      const lage = () =>
        page.locator(SCROLLER).evaluate((sc) => ({
          oben: Math.round(sc.scrollTop),
          unten: Math.round(sc.scrollHeight - sc.clientHeight - sc.scrollTop),
        }));
      // Gewartet wird, bis der Bildlauf am Rand steht oder sich bewegt hat;
      // nach unten muss er danach vom Anfang weg sein, sonst prüfte der Fall
      // einen ungerollten Editor.
      const rad = async (dy) => {
        const vorher = (await lage()).oben;
        const box = await page.locator(SCROLLER).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, dy);
        await expect
          .poll(async () => {
            const l = await lage();
            return l.oben !== vorher || (dy > 0 ? l.unten <= 1 : l.oben === 0);
          })
          .toBe(true);
        // Ein animierter Bildlauf rollt nach: Erst zwei gleiche Lagen in Folge
        // gelten als Stillstand.
        let letzte = -1;
        await expect
          .poll(async () => {
            const jetzt = (await lage()).oben;
            const still = jetzt === letzte;
            letzte = jetzt;
            return still;
          })
          .toBe(true);
        if (dy > 0) expect((await lage()).oben, 'gerollt').toBeGreaterThan(0);
      };
      const abschnitt = () => page.locator(EINTRAG).filter({ hasText: 'Abschnitt A1' });
      const hinUndZurueck = async () => {
        // Das zweite Dokument steht in seiner eigenen Ansicht («Gerendert»);
        // gewartet wird deshalb auf das Inhaltsverzeichnis, nicht auf den Editor.
        // Der Fehler setzt voraus, dass der Editor dabei verborgen ist.
        await reiter('Zweites').click();
        await expect(page.locator(EINTRAG).first()).toContainText('Zweites');
        await expect(page.locator(QUELLE)).toBeHidden();
        await reiter('Erstes').click();
        await expect(page.locator(EINTRAG).first()).toContainText('Titel');
        await expect(page.locator(SCROLLER)).toBeVisible();
        // Bewusst eine feste Frist statt einer Bedingung: Der Fehler ist eine
        // Fläche, die leer bleibt, bis der Anwender rollt. Auf Zeilen zu warten,
        // hieße auf das Ausbleiben des Fehlers zu warten; gemessen wird nach der
        // Zeit, in der ein Anwender hinsieht.
        await page.waitForTimeout(1000);
      };
      const protokoll = [];
      const pruefe = async (schritt) => {
        const s = await sichtbareZeilen(page);
        protokoll.push({ schritt, ...s });
        return s.zeilen;
      };
      try {
        await expect(page.locator(SEL.tabs0)).toHaveCount(2, { timeout: 20000 });
        await reiter('Erstes').click();
        await ansicht(app, modus);
        await expect(page.locator(SEL.editorContent0)).toBeVisible({ timeout: 20000 });
        await page.locator('#btn-outline').click();
        await expect(page.locator(EINTRAG).first()).toBeVisible({ timeout: 20000 });

        // Wie Handgriff 3 der Abnahme: rollen, Kapitel A zu, Wechsel.
        await rad(1800);
        await dreieck('Kapitel A').click();
        await expect(abschnitt()).toBeHidden();
        await hinUndZurueck();
        const a = await pruefe('zugeklappt, nach Wechsel');

        await rad(1800);
        await dreieck('Kapitel A').click();
        await expect(abschnitt()).toBeVisible();
        const b = await pruefe('aufgeklappt');
        await rad(-3000);
        await hinUndZurueck();
        const c = await pruefe('nach oben gerollt, nach Wechsel');

        await rad(6000);
        await hinUndZurueck();
        const d = await pruefe('nach unten gerollt, nach Wechsel');

        // Der Fehler hängt am Zeitverlauf: Der Editor war verborgen, und ob
        // seine Sichtbarkeit vor oder nach dem Bildlauf gemeldet wird, wechselt.
        // Deshalb wird der Wechsel an wechselnden Stellen mehrfach wiederholt.
        const weitere = [];
        for (let i = 0; i < 6; i++) {
          await rad(i % 2 === 0 ? -1500 : 6000);
          await hinUndZurueck();
          weitere.push(await pruefe(`Wiederholung ${i + 1}, nach Wechsel`));
        }

        const messung = JSON.stringify(protokoll);
        expect(a, `zugeklappt, nach Wechsel: ${messung}`).toBeGreaterThan(5);
        expect(b, `aufgeklappt: ${messung}`).toBeGreaterThan(5);
        expect(c, `nach oben gerollt, nach Wechsel: ${messung}`).toBeGreaterThan(5);
        expect(d, `nach unten gerollt, nach Wechsel: ${messung}`).toBeGreaterThan(5);
        weitere.forEach((z, i) =>
          expect(z, `Wiederholung ${i + 1}: ${messung}`).toBeGreaterThan(5),
        );
      } finally {
        await closeApp(app, userData);
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    });
  }
});
