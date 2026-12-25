// 4T-001345 (Epic 3E-000239): E2E-Funktions-Specs der stehenden Tabelle und
// ihrer Zell-Eingabe. Geprueft wird am laufenden Programm, was der Unit-Fall
// nicht erreicht: dass die Tabelle mit der Schreibmarke in ihr gerendert
// stehen bleibt und unveraendert aussieht, dass die bearbeitete Zelle ohne
// Layout-Sprung erkennbar ist, dass Getipptes an der richtigen Stelle des
// Quelltextes ankommt und dass die Wege daneben — Code-Block, Undo, Redo,
// Aenderungs-Zustand, Quelltext-Ansicht — unberuehrt bleiben.
'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const FIXTURE = path.resolve(__dirname, '..', '..', 'fixtures', 'funktionen', 'tabellen-klick.md');
// 4T-002574: eine einzige Tabelle mit fünfundzwanzig Spalten, breiter als
// jedes Fenster, darunter ein kurzer Absatz (TZ-11).
const FIXTURE_BREIT = path.resolve(
  __dirname,
  '..',
  '..',
  'fixtures',
  'funktionen',
  'tabelle-breiter-als-fenster.md',
);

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

async function liveBearbeiten(app, page) {
  await expect(page.locator(SEL.tabs0).first()).toBeVisible();
  await sendMenuChannel(app, 'menu:viewChange', 'live');
  await expect(page.locator(SEL.editorContent0)).toBeVisible();
  await page.locator(SEL.btnEdit).click();
  await expect(page.locator('.pane-group[data-pane="0"] .pane-source-editor')).not.toHaveClass(
    /read-only/,
  );
}

const ersteTabelle = (page) => page.locator(`${SEL.editorContent0} .cm-live-block table`).first();
const eingabe = (page) => page.locator('.cm-live-tabelle-eingabe');

async function editorZeilen(page) {
  return await page
    .locator(SEL.editorContent0)
    .evaluate((el) => Array.from(el.querySelectorAll('.cm-line')).map((z) => z.textContent));
}

async function datenZeile(page, index) {
  return await ersteTabelle(page).evaluate(
    (t, i) =>
      Array.from(t.querySelectorAll('tbody tr')[i].querySelectorAll('td')).map(
        (c) => c.textContent,
      ),
    index,
  );
}

// Zelle oeffnen, Inhalt vollstaendig ersetzen, uebernehmen.
async function schreibeZelle(page, zelle, text) {
  await zelle.click();
  await expect(eingabe(page)).toBeVisible();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await expect(eingabe(page)).toHaveCount(0);
}

test.describe('TZ-01: Tabelle bleibt bei stehender Schreibmarke', () => {
  test('die Tabelle bleibt gerendert und sieht unveraendert aus (AK1, AK2)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = ersteTabelle(page);
      await expect(tabelle).toBeVisible();
      const gestalt = async () =>
        await tabelle.evaluate((t) => ({
          zellen: Array.from(t.querySelectorAll('th, td')).map((c) => ({
            text: c.textContent,
            bearbeitet: c.classList.contains('cm-live-tabelle-bearbeitet'),
          })),
          breite: t.getBoundingClientRect().width,
          hoehe: t.getBoundingClientRect().height,
        }));
      const vorher = await gestalt();
      await page
        .locator(`${SEL.editorContent0} .cm-line`)
        .filter({ hasText: 'Absatz vor der Tabelle.' })
        .first()
        .click();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      // AK1: kein Aufklappen in den Quelltext.
      await expect(tabelle).toBeVisible();
      const zeilen = await editorZeilen(page);
      expect(zeilen.some((z) => z.trim() === '| A | B | C |')).toBe(false);
      // 4T-001346: Der Pfeiltasten-Weg endet sichtbar in einer Zelle.
      await expect(eingabe(page)).toBeVisible();
      await expect(tabelle.locator('.cm-live-tabelle-bearbeitet')).toHaveCount(1);
      // AK2: dieselbe Darstellung wie ohne Schreibmarke in der Tabelle — kein
      // Wechsel des Mediums, kein Sprung im Layout. Gemeint ist ausdruecklich
      // nicht ein Zeichen-gleiches DOM: Die eine bearbeitete Zelle MUSS sich
      // abheben, das verlangt AK3. Verglichen wird deshalb alles ausser ihr.
      const nachher = await gestalt();
      expect(nachher.zellen).toHaveLength(vorher.zellen.length);
      expect(nachher.zellen.filter((z) => z.bearbeitet)).toHaveLength(1);
      for (let i = 0; i < nachher.zellen.length; i++) {
        if (nachher.zellen[i].bearbeitet) continue;
        expect(nachher.zellen[i].text, `Zelle ${i} hat sich geaendert`).toBe(vorher.zellen[i].text);
      }
      expect(Math.abs(nachher.breite - vorher.breite)).toBeLessThanOrEqual(1);
      expect(Math.abs(nachher.hoehe - vorher.hoehe)).toBeLessThanOrEqual(1);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

// 4T-001812: TZ-02 misst über eine Breiten-Reihe statt bei einer Breite. Der
// Sprung trat nur auf, wenn der Inhalt des Editors breiter ist als das Fenster
// (hier wegen der dreißig Spalten breiten zweiten Tabelle der Fixture); ab
// welcher Fensterbreite das gilt, hängt an der Schriftmetrik der Plattform —
// gemessen am 2026-09-19 Windows rot bei 1400 px und grün bei 1600 px, der
// Linux-Container rot bei 1600 px. Die schmale Breite liegt auf beiden Seiten
// im Überlauf, und der Fall stellt das fest, statt es anzunehmen; die breite
// liegt auf Windows ohne Überlauf.
const TZ02_BREITEN = [
  { breite: 1400, ueberlauf: true },
  { breite: 2200, ueberlauf: false },
];

test.describe('TZ-02: Kennzeichnung der bearbeiteten Zelle', () => {
  for (const { breite, ueberlauf } of TZ02_BREITEN) {
    test(`die Zelle ist erkennbar, und die Tabelle springt beim Zellwechsel nicht (AK3), ${breite} px`, async () => {
      const { app, page, userData } = await launchApp({ args: [FIXTURE] });
      try {
        await hauptSenden(
          app,
          ({ BrowserWindow }, b) => {
            const win = BrowserWindow.getAllWindows()[0];
            if (win && !win.isDestroyed()) win.setContentSize(b, 800);
          },
          breite,
        );
        await liveBearbeiten(app, page);
        const tabelle = ersteTabelle(page);
        await expect(tabelle).toBeVisible();
        if (ueberlauf) {
          // Vorbedingung: Eine Tabelle ist breiter als das Fenster. Ohne sie
          // prüfte die schmale Breite dasselbe wie die breite. 4T-002574: Den
          // Überstand trägt der Kasten der Tabelle, nicht mehr der Editor.
          await expect
            .poll(() =>
              tabelle.evaluate((t) => {
                const kaesten = t.closest('.cm-content').querySelectorAll('.cm-live-block');
                return Math.max(...[...kaesten].map((k) => k.scrollWidth - k.clientWidth));
              }),
            )
            .toBeGreaterThan(20);
        }
        // Gemessen wird die Tabelle als Ganzes: Ein Sprung beim Oeffnen oder
        // Wechseln einer Zelle zeigte sich an ihrer Breite oder Hoehe. Die
        // Toleranz von einem Pixel ist die Rundung der Feld-Breite auf ganze
        // Pixel; ohne die Festlegung der Breite lag der Unterschied bei 142 px
        // (gemessen am 2026-09-04), also beim Doppelten der Tabellen-Breite.
        // 4T-001812: Der waagerechte Sprung zeigte sich an ihrem linken Rand.
        const masse = async () =>
          await tabelle.evaluate((t) => {
            const r = t.getBoundingClientRect();
            return { breite: r.width, hoehe: r.height, links: r.left, oben: r.top };
          });
        const nah = (ist, soll, schritt) => {
          for (const feld of Object.keys(soll)) {
            expect(
              Math.abs(ist[feld] - soll[feld]),
              `${schritt}: ${feld} weicht ab (${ist[feld]} statt ${soll[feld]})`,
            ).toBeLessThanOrEqual(1);
          }
        };
        const vorher = await masse();

        const ersteZelle = tabelle.locator('tbody tr').first().locator('td').nth(0);
        await ersteZelle.click();
        await expect(eingabe(page)).toBeVisible();
        await expect(ersteZelle).toHaveClass(/cm-live-tabelle-bearbeitet/);
        const inErsterZelle = await masse();

        // Zellwechsel: zweite Zelle derselben Zeile.
        const zweiteZelle = tabelle.locator('tbody tr').first().locator('td').nth(1);
        await zweiteZelle.click();
        await expect(zweiteZelle).toHaveClass(/cm-live-tabelle-bearbeitet/);
        await expect(ersteZelle).not.toHaveClass(/cm-live-tabelle-bearbeitet/);
        const inZweiterZelle = await masse();

        // 4T-001812: Zellwechsel über die Tastatur, der eigene Weg des
        // Zellsprungs (gemessen vor der Behebung: 80,8 px bei 1400 px).
        const dritteZelle = tabelle.locator('tbody tr').first().locator('td').nth(2);
        await page.keyboard.press('Tab');
        await expect(dritteZelle).toHaveClass(/cm-live-tabelle-bearbeitet/);
        const inDritterZelle = await masse();

        nah(inErsterZelle, vorher, 'erste Zelle');
        nah(inZweiterZelle, vorher, 'zweite Zelle');
        nah(inDritterZelle, vorher, 'dritte Zelle');
      } finally {
        await closeApp(app, userData, { force: true });
      }
    });
  }
});

test.describe('TZ-03: Getippter Text im Quelltext', () => {
  test('der Text steht danach an der richtigen Stelle des Quelltextes (AK4)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = ersteTabelle(page);
      await expect(tabelle).toBeVisible();
      await schreibeZelle(
        page,
        tabelle.locator('tbody tr').first().locator('td').nth(1),
        'geaendert',
      );
      expect(await datenZeile(page, 0)).toEqual(['a1', 'geaendert', 'c1']);
      // Gegenprobe im Quelltext: nur die Zelle ist ersetzt, der Rest der
      // Tabelle steht Zeichen fuer Zeichen unveraendert.
      await sendMenuChannel(app, 'menu:viewChange', 'source');
      const zeilen = await editorZeilen(page);
      expect(zeilen).toContain('| a1 | geaendert | c1 |');
      expect(zeilen).toContain('| A | B | C |');
      expect(zeilen).toContain('| --- | --- | --- |');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TZ-04: Pipe-Zeichen als Text', () => {
  test('ein getipptes Pipe-Zeichen zerstoert die Tabelle nicht (AK5)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = ersteTabelle(page);
      await expect(tabelle).toBeVisible();
      await schreibeZelle(page, tabelle.locator('tbody tr').first().locator('td').nth(1), 'a|b');
      // Die Tabelle hat weiterhin drei Spalten, und das Zeichen steht als Text
      // in der Zelle statt als Zell-Trenner zu wirken.
      const zellen = await datenZeile(page, 0);
      expect(zellen).toHaveLength(3);
      expect(zellen[1]).toBe('a|b');
      expect(zellen[2]).toBe('c1');
      await sendMenuChannel(app, 'menu:viewChange', 'source');
      const zeilen = await editorZeilen(page);
      expect(zeilen.some((z) => z.includes('a\\|b'))).toBe(true);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TZ-05: Undo und Redo', () => {
  test('eine Zell-Aenderung ist ein Schritt (AK6)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = ersteTabelle(page);
      await expect(tabelle).toBeVisible();
      await schreibeZelle(
        page,
        tabelle.locator('tbody tr').first().locator('td').nth(1),
        'geaendert',
      );
      expect(await datenZeile(page, 0)).toEqual(['a1', 'geaendert', 'c1']);
      await page.keyboard.press('Control+z');
      await expect.poll(async () => (await datenZeile(page, 0))[1]).toBe('b1');
      // Der Rest des Dokuments ist dabei unberuehrt geblieben.
      expect(await datenZeile(page, 0)).toEqual(['a1', 'b1', 'c1']);
      await page.keyboard.press('Control+y');
      await expect.poll(async () => (await datenZeile(page, 0))[1]).toBe('geaendert');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TZ-06: Aenderungs-Zustand', () => {
  test('die Datei gilt nach einer Zell-Aenderung als geaendert (AK7)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = ersteTabelle(page);
      await expect(tabelle).toBeVisible();
      const schmutzigVorher = await page.evaluate(
        () => !!document.querySelector('.tab.dirty, .tab .tab-dirty'),
      );
      expect(schmutzigVorher).toBe(false);
      await schreibeZelle(
        page,
        tabelle.locator('tbody tr').first().locator('td').nth(1),
        'geaendert',
      );
      await expect
        .poll(async () =>
          page.evaluate(() => !!document.querySelector('.tab.dirty, .tab .tab-dirty')),
        )
        .toBe(true);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TZ-07: Abbruch mit Escape', () => {
  test('Escape verwirft die Eingabe, ohne zu schreiben', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = ersteTabelle(page);
      await expect(tabelle).toBeVisible();
      const zelle = tabelle.locator('tbody tr').first().locator('td').nth(1);
      await zelle.click();
      await expect(eingabe(page)).toBeVisible();
      await page.keyboard.press('Control+a');
      await page.keyboard.type('verworfen');
      await page.keyboard.press('Escape');
      await expect(eingabe(page)).toHaveCount(0);
      expect(await datenZeile(page, 0)).toEqual(['a1', 'b1', 'c1']);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TZ-08: Andere Block-Konstrukte', () => {
  test('ein Code-Block klappt weiterhin auf (AK10)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const codeWidget = page.locator(`${SEL.editorContent0} .cm-live-block pre`);
      await expect(codeWidget).toBeVisible();
      // Erreicht wird der Code-Block ueber die Tastatur: Sein Widget reicht
      // Zeiger-Ereignisse nicht an den Editor weiter, und das ist genau der
      // Bestandszustand, den dieser Fall bewahrt sehen will.
      await page
        .locator(`${SEL.editorContent0} .cm-line`)
        .filter({ hasText: 'Ein Code-Block als Gegenprobe' })
        .first()
        .click();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      // Der Code-Block zeigt seinen Quelltext, sobald die Schreibmarke in ihm
      // steht — die Tabellen-Ausnahme greift nur fuer Tabellen.
      await expect
        .poll(async () => (await editorZeilen(page)).some((z) => z.trim() === '```js'))
        .toBe(true);
      // Die Tabelle daneben steht unveraendert gerendert.
      await expect(ersteTabelle(page)).toBeVisible();
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TZ-09: Quelltext-Ansicht', () => {
  test('der Tabellen-Quelltext steht unveraendert zur Verfuegung (AK11)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await sendMenuChannel(app, 'menu:viewChange', 'source');
      const zeilen = await editorZeilen(page);
      expect(zeilen).toContain('| A | B | C |');
      expect(zeilen).toContain('| --- | --- | --- |');
      expect(zeilen).toContain('| a1 | b1 | c1 |');
      await expect(page.locator(`${SEL.editorContent0} .cm-live-block`)).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

// 4T-002055 (Epic 3E-000360): Eine Tabelle in einem Zitat und in einer
// Hinweis-Box erscheint im Live-Modus als Raster, und eine Eingabe in eine
// Zelle lässt die Zitat-Präfixe aller Zeilen stehen (Weg A).
const FIXTURE_ZITAT = path.resolve(
  __dirname,
  '..',
  '..',
  'fixtures',
  'funktionen',
  'tabellen-im-zitat.md',
);

test.describe('TZ-10: Tabelle im Zitat und in der Hinweis-Box', () => {
  test('beide Tabellen als Raster, die Eingabe steht mit Präfix im Quelltext', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE_ZITAT] });
    try {
      await liveBearbeiten(app, page);
      const tabellen = page.locator(`${SEL.editorContent0} .cm-live-block table`);
      await expect(tabellen).toHaveCount(2);
      await expect(tabellen.nth(1)).toContainText('Miete');
      await schreibeZelle(
        page,
        tabellen.first().locator('tbody tr').first().locator('td').nth(1),
        '105',
      );
      expect(await datenZeile(page, 0)).toEqual(['Januar', '105']);
      await sendMenuChannel(app, 'menu:viewChange', 'source');
      const zeilen = await editorZeilen(page);
      const zitat = zeilen.slice(zeilen.indexOf('> Umsatz im ersten Quartal'));
      expect(zitat.slice(0, 6)).toEqual([
        '> Umsatz im ersten Quartal',
        '>',
        '> | Monat | Umsatz |',
        '> |---|---|',
        '> | Januar | 105 |',
        '> | Februar | 20 |',
      ]);
      expect(zeilen).toContain('> | Miete | 800 |');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

// 4T-002574 (Stories 4S-000859 und 4S-000112): Eine Tabelle, die breiter ist
// als das Fenster, rollt in ihrem eigenen Rahmen; der übrige Editor wird nicht
// waagerecht verschiebbar. Gemessen wird der waagerechte Überstand am
// Bildlauf-Bereich des Editors (`.cm-scroller`) und am Block, dazu die
// waagerechte Bildlauf-Position nach Pfeil-Schritten zwischen dem Absatz unter
// der Tabelle und der leeren Zeile davor, je mit und ohne Zeilenumbruch. Der
// Überstand des Editors wird vor dem des Blocks geprüft, damit ein roter Lauf
// die gemessene Verschiebbarkeit des Editors zeigt.
//
// Mit Zeilenumbruch gibt es nichts zu rollen (gemessen am 2026-12-23 in der
// Prüfmaschine): Die Zellen erben den Umbruch der Zeile, die Tabelle bricht in
// ihren Zellen um und passt in das Fenster (1527 px breit bei 1527 px Kasten,
// dafür 267 px hoch statt 75 px). Erwartet wird dort deshalb, dass weder der
// Editor noch der Kasten einen Überstand hat.
test.describe('TZ-11: Tabelle breiter als das Fenster', () => {
  test('nur die Tabelle rollt waagerecht, der Editor nicht, mit und ohne Zeilenumbruch', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE_BREIT] });
    try {
      await liveBearbeiten(app, page);
      const scroller = page.locator('.pane-group[data-pane="0"] .pane-source .cm-scroller').first();
      const block = page.locator(`${SEL.editorContent0} .cm-live-block`).first();
      const absatz = page
        .locator(`${SEL.editorContent0} .cm-line`, { hasText: 'Kurzer Absatz' })
        .first();
      const messung = async () => ({
        umbruch: await page
          .locator(SEL.editorContent0)
          .evaluate((el) => el.classList.contains('cm-lineWrapping')),
        editor: await scroller.evaluate((el) => el.scrollWidth - el.clientWidth),
        block: await block.evaluate((el) => el.scrollWidth - el.clientWidth),
        links: await scroller.evaluate((el) => el.scrollLeft),
      });
      const pruefe = async (zustand, umbruch) => {
        await absatz.click();
        await expect(block).toBeVisible();
        const erst = await messung();
        expect(erst.editor, `${zustand}: Editor waagerecht verschiebbar`).toBeLessThanOrEqual(0);
        if (umbruch) {
          await expect
            .poll(async () => (await messung()).block, {
              message: `${zustand}: Tabelle passt nicht in ihren Rahmen`,
            })
            .toBeLessThanOrEqual(0);
        } else {
          await expect
            .poll(async () => (await messung()).block, {
              message: `${zustand}: Tabelle rollt nicht in ihrem Rahmen`,
            })
            .toBeGreaterThan(0);
        }
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowUp');
        const nach = await messung();
        expect(nach.links, `${zustand}: Pfeil-Schritt verschiebt den Editor`).toBe(0);
        expect(
          nach.editor,
          `${zustand}: Editor nach Pfeil-Schritt verschiebbar`,
        ).toBeLessThanOrEqual(0);
      };
      const vorher = (await messung()).umbruch;
      await pruefe(vorher ? 'mit Zeilenumbruch' : 'ohne Zeilenumbruch', vorher);
      // Den Zeilenumbruch umschalten und dasselbe im anderen Zustand messen.
      await page.locator('#btn-wrap').click();
      await expect.poll(async () => (await messung()).umbruch).toBe(!vorher);
      await pruefe(vorher ? 'ohne Zeilenumbruch' : 'mit Zeilenumbruch', !vorher);
    } finally {
      // Der Schalter hinterlässt absichtlich einen geänderten Puffer (4T-000572).
      await closeApp(app, userData, { force: true });
    }
  });
});
