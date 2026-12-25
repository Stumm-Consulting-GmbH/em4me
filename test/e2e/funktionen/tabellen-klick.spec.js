// 4T-001344 (Epic 3E-000239): E2E-Funktions-Specs des Klicks in die gerenderte
// Pipe-Tabelle der Live-Ansicht. Geprueft wird am laufenden Programm, was der
// Unit-Fall nicht erreicht: dass der Klick die sichtbar getroffene Zelle meint,
// dass die Wege daneben unveraendert bleiben und dass die Lese-Ansicht
// unberuehrt ist.
//
// **Beobachtet wird an der gerenderten Tabelle, nicht am Quelltext.** Bis
// 4T-001345 klappte die Tabelle nach dem Klick in ihren Quelltext auf, und die
// Faelle lasen die Marke aus den Quelltext-Zeilen. Seit der Aufklapp-Ausnahme
// (Entscheidung E2 des Epics) bleibt die Tabelle stehen; die Marke steht damit
// in der gerenderten Zelle, und dort wird sie gelesen. Der gepruefte Sachverhalt
// ist derselbe geblieben: Der Klick trifft die Zelle, die er sichtbar trifft.
'use strict';

const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const FIXTURE = path.resolve(__dirname, '..', '..', 'fixtures', 'funktionen', 'tabellen-klick.md');
// 4T-001952: eigene Fixture, weil tabellen-klick.md weiteren Specs gehört.
const FIXTURE_PERSPECTIVE = path.resolve(
  __dirname,
  '..',
  '..',
  'fixtures',
  'funktionen',
  'perspective-klick.md',
);
const MARKE = 'ZZMARKEZZ';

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

// Live-Ansicht mit eingeschaltetem Bearbeiten-Modus.
async function liveBearbeiten(app, page) {
  await expect(page.locator(SEL.tabs0).first()).toBeVisible();
  await sendMenuChannel(app, 'menu:viewChange', 'live');
  await expect(page.locator(SEL.editorContent0)).toBeVisible();
  await page.locator(SEL.btnEdit).click();
  await expect(page.locator('.pane-group[data-pane="0"] .pane-source-editor')).not.toHaveClass(
    /read-only/,
  );
}

// Fenster schmal stellen. Die breite Tabelle rollt nur, wenn sie breiter ist
// als der Bereich, in dem sie steht; auf einem grossen Bildschirm ist der
// Editor-Bereich sonst breiter als jede vertretbar grosse Fixture-Tabelle
// (gemessen am 2026-09-04: 2945 px Bereichs-Breite bei 2945 px Tabelle).
async function fensterSchmal(app, page) {
  await hauptSenden(app, ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win && !win.isDestroyed()) win.setSize(900, 700);
  });
  await expect.poll(async () => await page.evaluate(() => window.innerWidth)).toBeLessThan(1000);
}

const liveTabellen = (page) => page.locator(`${SEL.editorContent0} .cm-live-block table`);

// Die Texte einer Zeile der gerenderten Tabelle. `zeile` ist 'kopf' oder der
// Index einer Datenzeile.
async function zellTexte(page, tabellenIndex, zeile) {
  return await liveTabellen(page)
    .nth(tabellenIndex)
    .evaluate((t, z) => {
      const zellen =
        z === 'kopf'
          ? t.querySelectorAll('thead th')
          : t.querySelectorAll('tbody tr')[z].querySelectorAll('td');
      return Array.from(zellen).map((c) => c.textContent);
    }, zeile);
}

// Die sichtbaren Editor-Zeilen als Text.
async function editorZeilen(page) {
  return await page
    .locator(SEL.editorContent0)
    .evaluate((el) => Array.from(el.querySelectorAll('.cm-line')).map((z) => z.textContent));
}

// Klick in eine Zelle, Marke tippen, Uebernahme mit Enter.
async function markiereZelle(page, zelle) {
  await zelle.click();
  await expect(page.locator('.cm-live-tabelle-eingabe')).toBeVisible();
  await page.keyboard.type(MARKE);
  await page.keyboard.press('Enter');
  await expect(page.locator('.cm-live-tabelle-eingabe')).toHaveCount(0);
}

test.describe('TK-01: Klick in eine Datenzelle', () => {
  test('die Schreibmarke landet in der angeklickten Zelle (AK1, AK3)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = liveTabellen(page).first();
      await expect(tabelle).toBeVisible();
      await markiereZelle(page, tabelle.locator('tbody tr').first().locator('td').nth(1));
      const zellen = await zellTexte(page, 0, 0);
      expect(zellen[0]).toBe('a1');
      // Die Marke steht IN der Zelle, an der angeklickten Stelle des
      // Zell-Textes (AK3): Der Bestand der Zelle bleibt, die Marke kommt dazu.
      expect(zellen[1]).toContain(MARKE);
      expect(zellen[1].replace(MARKE, '')).toBe('b1');
      expect(zellen[2]).toBe('c1');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-02: Klick in eine Kopfzelle', () => {
  test('die Schreibmarke landet in der angeklickten Kopfzelle (AK2)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = liveTabellen(page).first();
      await expect(tabelle).toBeVisible();
      await markiereZelle(page, tabelle.locator('thead th').nth(2));
      const zellen = await zellTexte(page, 0, 'kopf');
      expect(zellen[0]).toBe('A');
      expect(zellen[1]).toBe('B');
      expect(zellen[2]).toContain(MARKE);
      expect(zellen[2].replace(MARKE, '')).toBe('C');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-03: Klick in eine leere Zelle', () => {
  test('die Schreibmarke landet in der leeren Zelle (AK4)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = liveTabellen(page).first();
      await expect(tabelle).toBeVisible();
      await markiereZelle(page, tabelle.locator('tbody tr').nth(1).locator('td').nth(1));
      const zellen = await zellTexte(page, 0, 1);
      expect(zellen[0]).toBe('a2');
      expect(zellen[1]).toBe(MARKE);
      expect(zellen[2]).toBe('c2');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-04: Klick neben die Tabelle', () => {
  test('der Absatz vor der Tabelle nimmt die Eingabe wie zuvor (AK5)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      const absatz = page
        .locator(`${SEL.editorContent0} .cm-line`)
        .filter({ hasText: 'Absatz vor der Tabelle.' })
        .first();
      await absatz.click();
      await page.keyboard.type(MARKE);
      const zeilen = await editorZeilen(page);
      const treffer = zeilen.filter((z) => z.includes(MARKE));
      expect(treffer).toHaveLength(1);
      expect(treffer[0]).toContain('Absatz vor der Tabelle.');
      // Die Tabelle bleibt unberuehrt und ohne geoeffnete Zelle stehen.
      await expect(liveTabellen(page).first()).toBeVisible();
      await expect(page.locator('.cm-live-tabelle-eingabe')).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-05: Weg ueber die Pfeiltasten', () => {
  test('von ausserhalb fuehrt die Pfeiltaste weiterhin in die Tabelle (AK6)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      await expect(liveTabellen(page).first()).toBeVisible();
      await page
        .locator(`${SEL.editorContent0} .cm-line`)
        .filter({ hasText: 'Absatz vor der Tabelle.' })
        .first()
        .click();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      // In der Tabelle angekommen: Ihre Zeile ist die aktive Zeile des Editors.
      // Dass sie dabei gerendert stehen bleibt, ist Gegenstand von 4T-001345.
      await expect
        .poll(async () =>
          page.evaluate(() => {
            const t = document.querySelector('.cm-editor .cm-live-block table');
            const zeile = t ? t.closest('.cm-line') : null;
            return !!zeile && zeile.classList.contains('cm-activeLine');
          }),
        )
        .toBe(true);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-06: Lese-Ansicht', () => {
  test('ein Klick in die Tabelle der Lese-Ansicht setzt keine Schreibmarke (AK8)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await sendMenuChannel(app, 'menu:viewChange', 'rendered');
      const zelle = page
        .locator(`${SEL.markdownBody0} table tbody tr`)
        .first()
        .locator('td')
        .nth(1);
      await expect(zelle).toBeVisible();
      await zelle.click();
      await expect(page.locator(`${SEL.editorContent0} .cm-cursor-primary`)).toHaveCount(0);
      await expect(page.locator('.cm-live-tabelle-eingabe')).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-07: Waagerecht gerollte Tabelle', () => {
  test('der Klick trifft die sichtbar angeklickte Zelle (AK9)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      await fensterSchmal(app, page);
      const tabelle = liveTabellen(page).nth(1);
      await expect(tabelle).toBeVisible();
      // Die letzte Spalte liegt ausserhalb des sichtbaren Ausschnitts; der
      // Klick rollt waagerecht dorthin. 4T-002574: Gerollt wird im
      // Widget-Kasten der Tabelle, nicht im Editor; der Kasten bleibt so breit
      // wie der Editor, auch ohne Zeilen-Umbruch. Bis dahin wuchs er mit dem
      // Inhalt, und der ganze Editor rollte (gemessen 2026-09-04).
      await tabelle.locator('tbody tr').first().locator('td').last().click();
      const gerollt = await tabelle.evaluate((t) => {
        const s = document.querySelector('.cm-editor .cm-scroller');
        return {
          block: t.closest('.cm-live-block').scrollLeft,
          editor: s ? s.scrollLeft : 0,
        };
      });
      expect(gerollt.block, 'Ohne waagerechtes Rollen prueft der Fall AK9 nicht').toBeGreaterThan(
        0,
      );
      expect(gerollt.editor, 'Editor waagerecht verschoben').toBe(0);
      await expect(page.locator('.cm-live-tabelle-eingabe')).toBeVisible();
      await page.keyboard.type(MARKE);
      await page.keyboard.press('Enter');
      const zellen = await zellTexte(page, 1, 0);
      expect(zellen).toHaveLength(30);
      expect(zellen[29]).toContain(MARKE);
      expect(zellen[29].replace(MARKE, '')).toBe('z30');
      expect(zellen[28]).toBe('z29');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

// 4T-002574: Eine Tabelle, die breiter ist als das Fenster, trägt ihren
// Überstand im eigenen Kasten. Bis dahin wurde der Inhalt des Editors so breit
// wie die breiteste Tabelle (gemessen 1444,9 px bei 1400 px), und ein
// Pfeil-Schritt in eine leere Zeile verschob den ganzen Editor waagerecht.
// Kennung TK-13 seit dem Hereinholen des Zug-Stands am 2026-12-23; bis dahin
// TK-08, das der Zug an den Klick in die Perspective-Tabelle vergibt (4T-001952).
test.describe('TK-13: Breite Tabelle und Pfeil-Schritt', () => {
  test('ein Pfeil-Schritt in die leere Zeile unter der Tabelle verschiebt den Editor nicht (4T-002574)', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE] });
    try {
      await liveBearbeiten(app, page);
      await fensterSchmal(app, page);
      const tabelle = liveTabellen(page).nth(1);
      await expect(tabelle).toBeVisible();
      const lage = () =>
        page.evaluate(() => {
          const s = document.querySelector('.cm-editor .cm-scroller');
          const kaesten = [...document.querySelectorAll('.cm-editor .cm-live-block')];
          return {
            editorUeberstand: s.scrollWidth - s.clientWidth,
            editorLinks: s.scrollLeft,
            blockUeberstand: Math.max(...kaesten.map((k) => k.scrollWidth - k.clientWidth)),
          };
        });
      // Vorbedingung: Die Tabelle ist breiter als ihr Kasten. Ohne sie prüfte
      // der Fall nichts.
      await expect.poll(async () => (await lage()).blockUeberstand).toBeGreaterThan(20);
      expect((await lage()).editorUeberstand, 'Editor waagerecht verschiebbar').toBeLessThanOrEqual(
        0,
      );
      await page
        .locator(`${SEL.editorContent0} .cm-line`)
        .filter({ hasText: 'Ein Code-Block als Gegenprobe' })
        .first()
        .click();
      // Ein Schritt nach oben führt in die leere Zeile unter der Tabelle, einer
      // zurück nach unten.
      await page.keyboard.press('ArrowUp');
      expect((await lage()).editorLinks, 'Editor nach Pfeil nach oben verschoben').toBe(0);
      await page.keyboard.press('ArrowDown');
      expect((await lage()).editorLinks, 'Editor nach Pfeil nach unten verschoben').toBe(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

// 4T-001952 (Story 4S-001011): Klick in eine Perspective-Tabelle. Anders als die
// Pipe-Tabelle klappt sie beim Klick zum Quelltext auf; beobachtet werden
// deshalb die Roh-Zeilen im Editor und die Zeile unter der Schreibmarke.

const perspectiveTabelle = (page, text) =>
  page
    .locator(`${SEL.editorContent0} .cm-live-block table.perspective-table`)
    .filter({ hasText: text });

const zelleMitText = (tabelle, text) =>
  tabelle.locator('th, td').filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });

// Zeile unter der Schreibmarke und ganzer Text (Zugang wie in
// datentabelle-live-kopf.spec.js).
async function editorStand(page) {
  return await page.evaluate((auswahl) => {
    const el = document.querySelector(auswahl);
    if (!el || !el.cmTile) return null;
    let tile = el.cmTile;
    while (tile.parent) tile = tile.parent;
    if (!tile || !tile.view) return null;
    const st = tile.view.state;
    return { zeile: st.doc.lineAt(st.selection.main.head).text, text: st.doc.toString() };
  }, SEL.editorContent0);
}

const markenZeile = async (page) => ((await editorStand(page)) || {}).zeile;

// Live-Ansicht bei ausgeschaltetem Bearbeiten.
async function liveLesen(app, page) {
  await expect(page.locator(SEL.tabs0).first()).toBeVisible();
  await sendMenuChannel(app, 'menu:viewChange', 'live');
  await expect(page.locator(SEL.editorContent0)).toBeVisible();
  await expect(page.locator(SEL.paneSourceEditor0)).toHaveClass(/read-only/);
}

test.describe('TK-08: Klick in eine Datenzelle der Perspective-Tabelle', () => {
  test('der Block öffnet als Quelltext, die Schreibmarke steht in der Zeile der Zelle', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE_PERSPECTIVE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = perspectiveTabelle(page, 'Februar');
      await expect(tabelle).toBeVisible();
      await zelleMitText(tabelle, '20').click();
      await expect(tabelle).toHaveCount(0);
      expect(await markenZeile(page)).toBe('| 20');
      const zeilen = await editorZeilen(page);
      expect(zeilen).toContain('{|');
      expect(zeilen).toContain('|-');
      // Getipptes landet am Anfang des Zell-Inhalts.
      await page.keyboard.type(MARKE);
      expect(await markenZeile(page)).toBe(`| ${MARKE}20`);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-09: Klick auf die Beschriftung der Perspective-Tabelle', () => {
  test('der Block öffnet, die Schreibmarke steht an seinem Anfang', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE_PERSPECTIVE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = perspectiveTabelle(page, 'Februar');
      await expect(tabelle).toBeVisible();
      await tabelle.locator('caption').click();
      await expect(tabelle).toHaveCount(0);
      expect(await markenZeile(page)).toBe('```perspective-table');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-10: Sortierbare Perspective-Tabelle', () => {
  test('der Kopf sortiert ohne zu öffnen, danach trifft der Klick die Quellzeile', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE_PERSPECTIVE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = perspectiveTabelle(page, 'Aarau');
      await expect(tabelle).toBeVisible();
      const vorher = await markenZeile(page);
      await tabelle.locator('th').first().click();
      await expect(tabelle.locator('tbody tr').first()).toContainText('Aarau');
      await expect(tabelle).toBeVisible();
      expect(await markenZeile(page)).toBe(vorher);
      await zelleMitText(tabelle, 'Zell').click();
      await expect(tabelle).toHaveCount(0);
      expect(await markenZeile(page)).toBe('| Zell');
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-11: Klick bei ausgeschaltetem Bearbeiten', () => {
  test('der Block öffnet, eine Eingabe ändert das Dokument nicht', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE_PERSPECTIVE] });
    try {
      await liveLesen(app, page);
      const tabelle = perspectiveTabelle(page, 'Februar');
      await expect(tabelle).toBeVisible();
      const { text } = await editorStand(page);
      await zelleMitText(tabelle, 'Januar').click();
      await expect(tabelle).toHaveCount(0);
      expect(await markenZeile(page)).toBe('| Januar');
      await page.keyboard.type(MARKE);
      expect((await editorStand(page)).text).toBe(text);
      await expect(page.locator(SEL.dirtyTab0)).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});

test.describe('TK-12: Perspective-Tabelle im Zitat', () => {
  test('die Schreibmarke steht hinter dem Zitat-Zeichen in der Zeile der Zelle', async () => {
    const { app, page, userData } = await launchApp({ args: [FIXTURE_PERSPECTIVE] });
    try {
      await liveBearbeiten(app, page);
      const tabelle = perspectiveTabelle(page, 'Miete');
      await expect(tabelle).toBeVisible();
      await zelleMitText(tabelle, '800').click();
      await expect(tabelle).toHaveCount(0);
      expect(await markenZeile(page)).toBe('> | 800');
      await page.keyboard.type(MARKE);
      expect(await markenZeile(page)).toBe(`> | ${MARKE}800`);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});
