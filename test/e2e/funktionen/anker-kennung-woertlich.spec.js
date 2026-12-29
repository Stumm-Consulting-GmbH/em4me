// 4T-003267 (Epic 3E-000500, Entscheidung vom 2026-12-21): Ablauf-Prüfdatei
// zum Sprung auf eine eigene Sprungziel-Kennung mit Großbuchstaben oder
// Sonderzeichen (`## Titel {#MeinId}`, `{#Mein.Id}`).
//
// AW-01: Der Wiki-Sprung `[[#MeinId]]`, der Wiki-Sprung `[[#Mein.Id]]` und der
// Markdown-Sprung `[a](#MeinId)` landen auf ihrer Überschrift, in der
// Lese-Ansicht und in der Live-Ansicht (Zeile der Schreibmarke). Vor der
// Behebung blieb der Wiki-Sprung stehen, weil seine Adresse nur die Slug-Form
// `meinid` trug. Die Regel selbst ist in
// test/unit/index-anker-kennung-woertlich.test.js und
// test/unit/renderer/anker-kennung-woertlich-klick.test.js bewiesen; hier zählt
// die Strecke am gebauten Fenster.
//
// Aufbau nach verweis-ziel-suche.spec.js (VZ-02). Läuft nur im Linux-Container
// und in der Prüfmaschine.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, warteAufDateiArgument } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { marke } = require('../helpers/diagramme-dialog');

const P0 = SEL.pane(0);
const BODY = SEL.markdownBody0;

const FUELLUNG = Array.from({ length: 80 }, (_, i) => `Füll-Absatz ${i + 1}.`);
const SPRUNG = [
  '# Sprung',
  '',
  '[[#MeinId|Wiki-Sprung]]',
  '',
  '[[#Mein.Id|Punkt-Sprung]]',
  '',
  '[Markdown-Sprung](#MeinId)',
  '',
  ...FUELLUNG.flatMap((z) => [z, '']),
  '## Erste {#MeinId}',
  '',
  ...FUELLUNG.flatMap((z) => [z, '']),
  '## Zweite {#Mein.Id}',
  '',
].join('\n');
const zeileVon = (text) => SPRUNG.split('\n').indexOf(text) + 1;

// Je Verweis: sichtbarer Text, Kennung der Überschrift, Zeile im Quelltext.
const FAELLE = [
  ['Wiki-Sprung', 'MeinId', zeileVon('## Erste {#MeinId}')],
  ['Punkt-Sprung', 'Mein.Id', zeileVon('## Zweite {#Mein.Id}')],
  ['Markdown-Sprung', 'MeinId', zeileVon('## Erste {#MeinId}')],
];

function raeumeAuf(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht rot machen */
  }
}

// Rollt alle Vorfahren an den Anfang (wie verweis-ziel-suche.spec.js).
async function nachOben(ziel) {
  await ziel.evaluate((el) => {
    for (let n = el.parentElement; n; n = n.parentElement) n.scrollTop = 0;
  });
}

test.describe('AW-01: Sprung auf eine eigene Kennung mit Großbuchstaben (4T-003267)', () => {
  test('Wiki- und Markdown-Sprung in Lese- und Live-Ansicht', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-anker-woertlich-'));
    const datei = path.join(dir, 'Sprung.md');
    fs.writeFileSync(datei, SPRUNG, 'utf8');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await warteAufDateiArgument(page, datei);

      // Lese-Ansicht: Die Überschrift kommt in den sichtbaren Bereich.
      for (const [text, kennung] of FAELLE) {
        const ziel = page.locator(`${BODY} [id="${kennung}"]`);
        await expect(ziel).toHaveCount(1);
        await nachOben(ziel);
        await expect(ziel).not.toBeInViewport();
        const verweis = page.locator(`${BODY} a`, { hasText: text });
        const href = await verweis.getAttribute('href');
        await verweis.click();
        await expect(ziel, `Lese-Ansicht, ${text} (href ${href})`).toBeInViewport({
          timeout: 3000,
        });
      }

      // Live-Ansicht: Gemessen wird die Zeile der Schreibmarke.
      await page.locator(SEL.viewBtn('live')).click();
      const inhalt = page.locator(P0.editorContent);
      for (const [text, , zeile] of FAELLE) {
        await inhalt.focus();
        await page.keyboard.press('Control+Home');
        await expect.poll(() => marke(page)).toBe(1);
        const verweis = page.locator(`${P0.editorContent} [data-live-link-href]`, {
          hasText: text,
        });
        const href = await verweis.getAttribute('data-live-link-href');
        await verweis.click();
        await expect
          .poll(() => marke(page), {
            message: `Live-Ansicht, ${text} (href ${href})`,
            timeout: 3000,
          })
          .toBe(zeile);
      }
    } finally {
      await closeApp(app, userData, { force: true });
      raeumeAuf(dir);
    }
  });
});
