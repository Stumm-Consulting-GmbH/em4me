// Code-Block in einer eingebetteten Notiz in der Ansicht «Live» (4T-003198).
//
// EC-01: Ein Code-Block in einer eingebetteten Notiz folgt dem Schalter
// «Zeilenumbruch» wie ein Code-Block im Dokument selbst; ohne Umbruch bleibt
// die Zeile ungebrochen und rollbar, und die Lese-Ansicht bricht nicht um
// (Story 4S-000112, AK1 und AK7).
//
// Die Fälle stammen aus der Vorarbeit vom 2026-12-16 (dort BT-05 in der
// gemeinsamen Prüfdatei mit 4T-002574). Sie stehen in einer eigenen Datei,
// weil 4T-002574 im anderen Bündel des Zuges umgesetzt wird.
//
// Gemessen wird am laufenden Editor: Überstand (scrollWidth gegen clientWidth)
// am Bildlauf-Bereich und am Block sowie die Roll-Lage nach einer echten
// waagerechten Rad-Bewegung. Ein Stilwert allein bewiese nicht, dass die
// Darstellung ihm folgt. Die Zusicherungen sind weich, damit ein roter Fall
// alle Messwerte nennt; jeder Fall legt seine Werte zusätzlich als Anmerkung
// «messung» im Bericht ab.
'use strict';
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, warteAufDateiArgument } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');

const vorlage = (name) => path.resolve(__dirname, '..', '..', 'fixtures', 'funktionen', name);

const EDITOR = SEL.paneSource0;
const EINBETTUNG = `${EDITOR} .cm-live-embed`;

function vermerke(name, werte) {
  const text = `${name}: ${JSON.stringify(werte)}`;
  test.info().annotations.push({ type: 'messung', description: text });
  return text;
}

// Klick an den sichtbaren Anfang einer Editor-Zeile. Bewusst über die Maus:
// Ein Klick des Prüf-Werkzeugs auf die ganze Zeile rollte den Editor vorher
// selbst waagerecht (gemessen 36 bis 46 px), und der Fall begänne verschoben.
// `versatz` wählt eine Nachbar-Zeile; zurück kommt der Text der Zeile.
async function klickeZeile(page, text, versatz = 0) {
  const punkt = await page.evaluate(
    ({ editor, text: gesucht, versatz: v }) => {
      const zeilen = [...document.querySelectorAll(`${editor} .cm-line`)];
      const zeile = zeilen[zeilen.findIndex((z) => z.textContent.includes(gesucht)) + v];
      const r = zeile.getBoundingClientRect();
      const leiste = document.querySelector(`${editor} .cm-gutters`).getBoundingClientRect();
      return { x: leiste.right + 40, y: r.top + r.height / 2, text: zeile.textContent };
    },
    { editor: EDITOR, text, versatz },
  );
  await page.mouse.click(punkt.x, punkt.y);
  return punkt.text;
}

async function oeffneLive(page, datei, ueberschrift = 'Start') {
  await warteAufDateiArgument(page, datei);
  await page.locator(SEL.viewBtn('live')).click();
  await expect(page.locator(SEL.content0)).toHaveClass(/view-live/);
  await expect(page.locator(`${EDITOR} .cm-line`, { hasText: ueberschrift }).first()).toBeVisible();
  // Die Schreibmarke auf die Überschrift, damit der Block als Widget steht.
  await klickeZeile(page, ueberschrift);
}

async function setzeUmbruch(page, an) {
  const inhalt = page.locator(SEL.editorContent0);
  const steht = () => inhalt.evaluate((el) => el.classList.contains('cm-lineWrapping'));
  if ((await steht()) !== an) await page.locator('#btn-wrap').click();
  await expect.poll(steht).toBe(an);
}

// Maße des Editors und eines Kastens darin samt seinem Inhalt (Tabelle oder
// `pre`). Zwei gleiche Messungen hintereinander, damit die Höhen- und
// Breiten-Runde des Editors abgeschlossen ist.
async function masse(page, kastenWahl, inhaltWahl) {
  const einmal = () =>
    page.evaluate(
      ({ editor, kastenWahl: k, inhaltWahl: i }) => {
        const rund = (n) => Math.round(n * 10) / 10;
        const roll = document.querySelector(`${editor} .cm-scroller`);
        const kasten = document.querySelector(k);
        const inhalt = document.querySelector(i);
        const m = (el) => ({
          breite: rund(el.getBoundingClientRect().width),
          links: rund(el.getBoundingClientRect().left),
          rechts: rund(el.getBoundingClientRect().right),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          scrollLeft: rund(el.scrollLeft),
        });
        return {
          editor: m(roll),
          inhaltsFlaeche: m(roll.querySelector('.cm-content')),
          kasten: m(kasten),
          inhalt: {
            ...m(inhalt),
            hoehe: rund(inhalt.getBoundingClientRect().height),
            whiteSpace: getComputedStyle(inhalt).whiteSpace,
          },
        };
      },
      { editor: EDITOR, kastenWahl, inhaltWahl },
    );
  let letzte = await einmal();
  await expect
    .poll(async () => {
      await page.waitForTimeout(100);
      const jetzt = await einmal();
      const gleich = JSON.stringify(jetzt) === JSON.stringify(letzte);
      letzte = jetzt;
      return gleich;
    })
    .toBe(true);
  return letzte;
}

const ueberstand = (m) => m.scrollWidth - m.clientWidth;

// Waagerechte Rad-Bewegung über dem Inhalt und die Roll-Lagen danach. Der
// Zeiger steht nahe dem linken oberen Rand, der in jeder Lage sichtbar ist.
// Das Rollen beginnt erst einige Bilder nach dem Rad; gewartet wird deshalb,
// bis sich eine der drei Lagen bewegt hat. Das ist zugleich die Vorbedingung:
// Bewegt sich nichts, hat der Fall nichts gemessen.
async function rolleWaagerecht(page, kastenWahl, inhaltWahl, weite) {
  const lagen = (m) => [m.editor.scrollLeft, m.kasten.scrollLeft, m.inhalt.scrollLeft];
  const vorher = lagen(await masse(page, kastenWahl, inhaltWahl)).join();
  const ziel = await page.locator(inhaltWahl).first().boundingBox();
  await page.mouse.move(Math.max(ziel.x, 0) + 120, ziel.y + 15);
  await page.mouse.wheel(weite, 0);
  await expect
    .poll(async () => lagen(await masse(page, kastenWahl, inhaltWahl)).join(), {
      message: 'Rad ohne Wirkung',
    })
    .not.toBe(vorher);
  return await masse(page, kastenWahl, inhaltWahl);
}

test.describe('EC-01: Code-Block in einer eingebetteten Notiz folgt dem Zeilenumbruch', () => {
  test('Umschalten wirkt ohne Wechsel der Ansicht, die Lese-Ansicht bleibt', async () => {
    const datei = 'einbettung-code-block.md';
    const { app, page, userData } = await launchApp({ args: [vorlage(datei)] });
    try {
      await oeffneLive(page, datei);
      const pre = `${EINBETTUNG} .wiki-embed-md-body pre`;
      await expect(page.locator(pre).first()).toBeVisible({ timeout: 20000 });

      const pruefeUmbruchEin = async (name) => {
        const m = await masse(page, EINBETTUNG, pre);
        const protokoll = vermerke(name, m);
        // Umgebrochen: kein Überstand am Block und mehr als eine Zeile hoch.
        expect.soft(m.inhalt.whiteSpace, protokoll).toBe('pre-wrap');
        expect.soft(ueberstand(m.inhalt), protokoll).toBeLessThanOrEqual(0);
        // Der Rahmen der Einbettung bleibt im Editor, der Editor steht.
        expect.soft(m.kasten.rechts, protokoll).toBeLessThanOrEqual(m.editor.rechts);
        expect.soft(ueberstand(m.editor), protokoll).toBe(0);
        return m;
      };
      await setzeUmbruch(page, true);
      const ein = await pruefeUmbruchEin('Einbettung, Umbruch ein');

      await setzeUmbruch(page, false);
      const aus = await masse(page, EINBETTUNG, pre);
      const protokollAus = vermerke('Einbettung, Umbruch aus', aus);
      expect.soft(aus.inhalt.whiteSpace, protokollAus).toBe('pre');
      expect
        .soft(Math.max(ueberstand(aus.inhalt), ueberstand(aus.editor)), protokollAus)
        .toBeGreaterThan(0);
      expect
        .soft(ein.inhalt.hoehe, `Höhe mit gegen ohne Umbruch, ${protokollAus}`)
        .toBeGreaterThan(aus.inhalt.hoehe);

      await setzeUmbruch(page, true);
      await pruefeUmbruchEin('Einbettung, Umbruch wieder ein');

      // Gegenprobe: Die Lese-Ansicht bricht Code nicht um.
      await page.locator(SEL.viewBtn('rendered')).click();
      const lese = page.locator(`${SEL.markdownBody0} .wiki-embed-md-body pre`).first();
      await expect(lese).toBeVisible();
      const gelesen = await lese.evaluate((el) => ({
        whiteSpace: getComputedStyle(el).whiteSpace,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
      const protokollLese = vermerke('Lese-Ansicht', gelesen);
      expect.soft(gelesen.whiteSpace, protokollLese).toBe('pre');
      expect.soft(ueberstand(gelesen), protokollLese).toBeGreaterThan(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });

  // Wortlaut von AK2: ungebrochen und durch waagerechtes Rollen erreichbar.
  // Der Überstand des Editors in dieser Lage steht nur im Messprotokoll; dass
  // er verschwindet, sagt kein Kriterium zu.
  test('ohne Umbruch bleibt die Zeile ungebrochen und ist rollbar', async () => {
    const datei = 'einbettung-code-block.md';
    const { app, page, userData } = await launchApp({ args: [vorlage(datei)] });
    try {
      await oeffneLive(page, datei);
      const pre = `${EINBETTUNG} .wiki-embed-md-body pre`;
      await expect(page.locator(pre).first()).toBeVisible({ timeout: 20000 });
      await setzeUmbruch(page, false);
      const vorher = await masse(page, EINBETTUNG, pre);
      const nachher = await rolleWaagerecht(page, EINBETTUNG, pre, 300);
      const protokoll = vermerke('Einbettung, Umbruch aus, Rad', {
        vorher,
        lageNachRad: { editor: nachher.editor.scrollLeft, inhalt: nachher.inhalt.scrollLeft },
      });
      expect.soft(vorher.inhalt.whiteSpace, protokoll).toBe('pre');
      expect.soft(ueberstand(vorher.inhalt), protokoll).toBeGreaterThan(0);
      expect.soft(nachher.inhalt.scrollLeft, protokoll).toBeGreaterThan(0);
    } finally {
      await closeApp(app, userData, { force: true });
    }
  });
});
