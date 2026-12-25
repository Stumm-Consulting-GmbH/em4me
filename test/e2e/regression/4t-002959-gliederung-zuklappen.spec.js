// 4T-002959 (Epic 3E-000462): Regressions-Prüfung zum Dreieck im
// Inhaltsverzeichnis an der laufenden Anwendung, in allen vier Ansichten.
//
// **Anlass.** Befund des Auftraggebers vom 2026-11-27: Ein Klick auf das
// Dreieck vor «Jetzt» in `Anstehend.md` drehte in der Ansicht «Gerendert» nur
// das Dreieck; die Punkte darunter blieben in der Liste stehen. Gefaltet wurde
// allein der verborgene Quelltext, und die Faltung tauchte erst beim Wechsel
// nach «Quellcode» auf.
//
// **Was der Fall tut.** Er öffnet eine Notiz im Aufbau von `Anstehend.md` mit
// eingeblendetem Inhaltsverzeichnis und prüft je Ansicht:
// - «Gerendert»: Dreieck nur an Einträgen mit Unterkapiteln (AK7); der Klick
//   klappt die Liste zu und wieder auf, der Einzug bleibt (AK4, AK7); der
//   Quelltext ist danach in «Quellcode» nicht gefaltet.
// - «Quellcode», «Geteilt», «Live»: Dreieck an jedem Eintrag (AK7); derselbe
//   Klick klappt die Liste zu und faltet zugleich die Region im Editor, der
//   zweite hebt beides auf (AK5).
// - Falten im Editor selbst (Tastenkürzel, derselbe Weg wie die Spur am Rand)
//   lässt die Liste offen und das Dreieck unverändert (AK6).
//
// Die Prüffälle der Einzel-Prüfung (`test/unit/renderer/gliederung-zuklappen.
// test.js`) decken Zustand je Reiter und verschachteltes Zuklappen; dieser
// Fall belegt das Zusammenspiel mit Editor, Ansichts-Wechsel und Darstellung.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const TEXT = [
  '# Anstehend',
  '',
  '## Jetzt',
  '',
  '### 77. Erster Punkt',
  '',
  'Text 77.',
  '',
  '### 78. Zweiter Punkt',
  '',
  'Text 78.',
  '',
  '#### 78.1 Unterpunkt',
  '',
  'Text 78.1.',
  '',
  '### 79. Dritter Punkt',
  '',
  'Text 79.',
  '',
  '## Später',
  '',
  'Text später.',
  '',
  '## Erledigt',
  '',
  'Text erledigt.',
  '',
].join('\n');

const ALLE = 8;
const ZU = 4; // Anstehend, Jetzt, Später, Erledigt
const BAUM = '.pane-group[data-pane="0"] .outline-tree';
const EINTRAG = `${BAUM} .outline-entry`;
const PLATZHALTER = '.pane-group[data-pane="0"] .cm-foldPlaceholder';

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

const sichtbar = (page) => page.locator(`${EINTRAG}:not([hidden])`).count();
const eintrag = (page, text) => page.locator(EINTRAG).filter({ hasText: text });
const dreieck = (page, text) => eintrag(page, text).locator('.outline-fold');

async function linkeKante(page, text) {
  const box = await eintrag(page, text).locator('.outline-fold').boundingBox();
  return box ? Math.round(box.x) : null;
}

// Klick auf das Dreieck vor «Jetzt» klappt zu und wieder auf; in den
// Bearbeitungs-Ansichten folgt die Faltung im Editor.
async function zuUndAuf(page, mitEditor) {
  await dreieck(page, 'Jetzt').click();
  await expect.poll(() => sichtbar(page), { message: 'zugeklappt' }).toBe(ZU);
  await expect(dreieck(page, 'Jetzt')).toHaveText('›');
  if (mitEditor) await expect(page.locator(PLATZHALTER)).toHaveCount(1);
  await dreieck(page, 'Jetzt').click();
  await expect.poll(() => sichtbar(page), { message: 'aufgeklappt' }).toBe(ALLE);
  await expect(dreieck(page, 'Jetzt')).toHaveText('⌄');
  await expect(page.locator(PLATZHALTER)).toHaveCount(0);
}

test.describe('4T-002959: Dreieck im Inhaltsverzeichnis klappt die Liste zu', () => {
  test('in allen vier Ansichten, ohne versteckte Faltung in «Gerendert»', async () => {
    test.setTimeout(120000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-2959-'));
    const datei = path.join(dir, 'Anstehend.md');
    fs.writeFileSync(datei, TEXT, 'utf8');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await expect(page.locator(SEL.tabs0)).toHaveCount(1, { timeout: 20000 });

      // «Gerendert»
      await ansicht(app, 'rendered');
      await expect(page.locator(SEL.markdownBody0)).toContainText('Text 79.', {
        timeout: 20000,
      });
      await page.locator('#btn-outline').click();
      await expect.poll(() => sichtbar(page), { timeout: 20000 }).toBe(ALLE);
      await expect(page.locator(`${BAUM} .outline-fold[data-action="fold"]`)).toHaveCount(3);
      await expect(dreieck(page, '77. Erster')).toHaveClass(/outline-fold-leer/);
      await expect(dreieck(page, '77. Erster')).not.toHaveAttribute('data-action', 'fold');
      const kanteVorher = await linkeKante(page, 'Jetzt');
      await dreieck(page, 'Jetzt').click();
      await expect.poll(() => sichtbar(page), { message: 'Gerendert zugeklappt' }).toBe(ZU);
      await expect(dreieck(page, 'Jetzt')).toHaveText('›');
      expect(await linkeKante(page, 'Jetzt')).toBe(kanteVorher);
      await dreieck(page, 'Jetzt').click();
      await expect.poll(() => sichtbar(page), { message: 'Gerendert aufgeklappt' }).toBe(ALLE);
      await expect(dreieck(page, 'Jetzt')).toHaveText('⌄');
      expect(await linkeKante(page, 'Jetzt')).toBe(kanteVorher);

      // «Quellcode»: keine Faltung aus «Gerendert» übrig, Dreieck an jedem Eintrag.
      await ansicht(app, 'source');
      await expect(page.locator(SEL.editorContent0)).toBeVisible();
      await expect(page.locator(PLATZHALTER)).toHaveCount(0);
      await expect(page.locator(`${BAUM} .outline-fold[data-action="fold"]`)).toHaveCount(ALLE);
      await zuUndAuf(page, true);

      // Falten im Editor ändert die Liste nicht (AK6).
      await page.locator(SEL.editorContent0).locator('.cm-line', { hasText: '## Jetzt' }).click();
      await page.keyboard.press('Control+Shift+[');
      await expect(page.locator(PLATZHALTER)).toHaveCount(1);
      await expect.poll(() => sichtbar(page), { message: 'Liste nach Editor-Faltung' }).toBe(ALLE);
      await expect(dreieck(page, 'Jetzt')).toHaveText('⌄');
      await page.keyboard.press('Control+Shift+]');
      await expect(page.locator(PLATZHALTER)).toHaveCount(0);

      // «Geteilt» und «Live»
      for (const modus of ['split', 'live']) {
        await ansicht(app, modus);
        await expect(page.locator(SEL.editorContent0)).toBeVisible();
        await expect(page.locator(`${BAUM} .outline-fold[data-action="fold"]`)).toHaveCount(ALLE);
        await zuUndAuf(page, true);
      }
    } finally {
      await closeApp(app, userData);
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});

// 4T-003194 (Epic 3E-000493): Zwei Dokumente in derselben Spalte. Der Editor
// tauscht beim Reiter-Wechsel den ganzen Text; die Faltung des ersten Dokuments
// muss danach wieder da sein, im Text wie in der Liste, und am zweiten darf sie
// nicht hängen. Dazu die Hervorhebung: Liegt die Schreibmarke (in «Gerendert»
// der Bildausschnitt) im zugeklappten Kapitel, trägt dieses die Klasse. Die
// Texte sind lang, damit «Gerendert» bis zum Abschnitt rollen kann.
const absaetze = (wort) => Array.from({ length: 40 }, (_, i) => `${wort} ${i + 1}.\n`);
const EINS = [
  '# Titel\n',
  '## Kapitel A\n',
  ...absaetze('Text A'),
  '### Abschnitt A1\n',
  ...absaetze('Text A1'),
  '## Kapitel B\n',
  ...absaetze('Text B'),
].join('\n');
const ZWEI = ['# Zweites\n', '## Kapitel A\n', '### Abschnitt A1\n', 'Text zwei.\n'].join('\n');

test.describe('4T-003194: Faltung und Hervorhebung über den Reiter-Wechsel', () => {
  test('in allen vier Ansichten mit zwei Dokumenten', async () => {
    test.setTimeout(120000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-3194-'));
    const eins = path.join(dir, 'Eins.md');
    const zwei = path.join(dir, 'Zwei.md');
    fs.writeFileSync(eins, EINS, 'utf8');
    fs.writeFileSync(zwei, ZWEI, 'utf8');
    const { app, page, userData } = await launchApp({ args: [eins, zwei] });
    const aktiv = page.locator(`${EINTRAG}.is-active`);
    const platzhalter = page.locator(PLATZHALTER);
    const zeige = async (name, kopf) => {
      await page.locator(SEL.tabs0).filter({ hasText: name }).click();
      await expect(page.locator(EINTRAG).first()).toContainText(kopf);
    };
    try {
      await expect(page.locator(SEL.tabs0)).toHaveCount(2, { timeout: 20000 });
      await page.locator('#btn-outline').click();
      await expect(page.locator(EINTRAG).first()).toBeVisible({ timeout: 20000 });

      for (const modus of ['source', 'split', 'live', 'rendered']) {
        await test.step(modus, async () => {
          const imText = modus !== 'rendered';
          const flaeche = page.locator(imText ? SEL.editorContent0 : SEL.markdownBody0);
          await zeige('Zwei', 'Zweites');
          await ansicht(app, modus);
          await expect(flaeche).toBeVisible();
          await zeige('Eins', 'Titel');
          await ansicht(app, modus);
          await expect(flaeche).toBeVisible();
          await expect.poll(() => sichtbar(page)).toBe(4);

          // Stelle im Abschnitt A1, im Text zwei Zeilen unter der Überschrift.
          // In «Gerendert» zählt der Bildausschnitt: Der Klick legt die
          // Überschrift unter die Titelzeile, ein Stück weiter gerollt steht
          // der Text des Abschnitts oben.
          await eintrag(page, 'Abschnitt A1').locator('.outline-label').click();
          if (imText) {
            await page.keyboard.press('ArrowDown');
            await page.keyboard.press('ArrowDown');
          } else {
            await expect(flaeche.locator('h3')).toBeInViewport();
            await flaeche.hover();
            await page.mouse.wheel(0, 300);
          }
          await expect(aktiv).toContainText('Abschnitt A1');

          // Zuklappen: Das Kapitel trägt die Hervorhebung (AK1).
          await dreieck(page, 'Kapitel A').click();
          await expect.poll(() => sichtbar(page)).toBe(3);
          await expect(aktiv).toHaveCount(1);
          await expect(aktiv).toContainText('Kapitel A');
          await expect(platzhalter).toHaveCount(imText ? 1 : 0);

          // Das zweite Dokument bleibt offen, obwohl es dieselben
          // Überschriften trägt (AK4).
          await zeige('Zwei', 'Zweites');
          await expect(flaeche).toContainText('Text zwei.');
          await expect.poll(() => sichtbar(page)).toBe(3);
          await expect(dreieck(page, 'Kapitel A')).toHaveText('⌄');
          await expect(platzhalter).toHaveCount(0);

          // Zurück: zu wie zuvor, in Liste und Text (AK3).
          await zeige('Eins', 'Titel');
          await expect.poll(() => sichtbar(page)).toBe(3);
          await expect(dreieck(page, 'Kapitel A')).toHaveText('›');
          await expect(platzhalter).toHaveCount(imText ? 1 : 0);
          await expect(aktiv).toContainText('Kapitel A');

          // Aufklappen: wieder die Überschrift selbst (AK2).
          await dreieck(page, 'Kapitel A').click();
          await expect.poll(() => sichtbar(page)).toBe(4);
          await expect(platzhalter).toHaveCount(0);
          await expect(aktiv).toContainText('Abschnitt A1');
        });
      }
    } finally {
      await closeApp(app, userData);
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});
