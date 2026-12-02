// 4T-002935 (Epic 3E-000454, Story 4S-001269): Ablauf-Prüfdatei der
// gemeinsamen Ziel-Suche der Verweise an der Oberfläche.
//
// VZ-01 prüft die Gruppen 4 bis 7 der Urteils-Tafel am Klick in der
// Lese-Ansicht und im Panel «Ausgehende Verweise»: Ein fehlendes Ziel meldet
// die Statusleiste, Bild und PDF öffnen als Anlage, die Schreibweise mit
// spitzen Klammern öffnet das Dokument, und `[[bild]]` ohne Endung öffnet das
// Bild als Anlage statt als Reiter. Die Ziel-Suche selbst ist in
// test/unit/renderer/verweis-ziel-tafel.test.js am echten Handler bewiesen;
// hier zählt die Strecke über Preload, Hauptprozess und Anzeige.
//
// VZ-02 prüft die Gruppe 8: Ein Markdown-Sprung `[t](#^name)` landet auf dem
// Block-Anker, in der Lese-Ansicht und in der Live-Ansicht (dem Klick-Weg des
// Editors; die Quelltext-Ansicht folgt keinem Verweis), wie der Wiki-Sprung
// `[[#^name]]` daneben. Die Messung im Linux-Container am 2026-11-27 (damals
// weiche Prüfungen) bestätigte den Fehler: Der Markdown-Sprung blieb in beiden
// Ansichten stehen, der Wiki-Sprung traf.
//
// Geöffnete Anlagen fängt der Fall im Hauptprozess ab (Muster
// anlagen.spec.js); kein Programm startet. Läuft nur im Linux-Container und in
// der Prüfmaschine.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const {
  launchApp,
  closeApp,
  warteAufDateiArgument,
  oeffneDokumentImFenster,
} = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');
const { marke } = require('../helpers/diagramme-dialog');

const P0 = SEL.pane(0);
const BODY = SEL.markdownBody0;
const HINWEIS = '#statusbar-hint';
const NICHT_ZU_OEFFNEN = 'Verknüpftes Ziel kann nicht geöffnet werden';
// Weiche Prüfungen der Messung VZ-02: Der Lauf zeigt alle vier Ergebnisse.

// 1x1-PNG (Muster anlagen.spec.js); hier zählt allein, dass die Datei da ist.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const START = [
  '# Start',
  '',
  'Wiki fehlt: [[Fehlt]]',
  '',
  'Markdown fehlt: [f](fehlt.md)',
  '',
  'Bild ohne Endung: [[bild]]',
  '',
  'Bericht: [p](doc.pdf)',
  '',
  'Leerzeichen: [l](<Leer Zeichen.md>)',
  '',
  'Bild mit Endung: [b](bild.png)',
  '',
].join('\n');

const FUELLUNG = Array.from({ length: 80 }, (_, i) => `Füll-Absatz ${i + 1}.`);
const SPRUNG = [
  '# Sprung',
  '',
  '[Markdown-Sprung](#^ziel)',
  '',
  '[[#^ziel|Wiki-Sprung]]',
  '',
  ...FUELLUNG.flatMap((z) => [z, '']),
  'Ziel-Absatz. ^ziel',
  '',
].join('\n');
const ZIEL_ZEILE = SPRUNG.split('\n').indexOf('Ziel-Absatz. ^ziel') + 1;

function machVerzeichnis() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-zielsuche-'));
  fs.writeFileSync(path.join(dir, 'Start.md'), START, 'utf8');
  fs.writeFileSync(path.join(dir, 'Leer Zeichen.md'), '# Leer Zeichen\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'doc.pdf'), 'PDF', 'utf8');
  fs.writeFileSync(path.join(dir, 'bild.png'), Buffer.from(PNG_BASE64, 'base64'));
  fs.writeFileSync(path.join(dir, 'Sprung.md'), SPRUNG, 'utf8');
  return dir;
}

function raeumeAuf(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht rot machen */
  }
}

// Fängt shell.openPath im Hauptprozess ab und sammelt die Aufrufe (Muster
// anlagen.spec.js, fangeOeffnenAb).
async function fangeOeffnenAb(app) {
  await hauptSenden(app, ({ shell }) => {
    globalThis.__geoeffnet = [];
    shell.openPath = async (p) => {
      globalThis.__geoeffnet.push(p);
      return '';
    };
  });
}

const geoeffnete = (app) => hauptLesen(app, () => globalThis.__geoeffnet || []);

// Die Meldung «nicht zu öffnen» erscheint; danach wartet der Fall, bis sie
// wieder verschwunden ist, damit die nächste Meldung eine neue ist.
async function erwarteMeldung(page) {
  await expect(page.locator(HINWEIS)).toHaveClass(/visible/);
  await expect(page.locator(HINWEIS)).toContainText(NICHT_ZU_OEFFNEN);
  await expect(page.locator(HINWEIS)).not.toHaveClass(/visible/, { timeout: 8000 });
}

// Alle scrollbaren Vorfahren eines Elements an den Anfang.
async function nachOben(ziel) {
  await ziel.evaluate((el) => {
    for (let n = el.parentElement; n; n = n.parentElement) n.scrollTop = 0;
  });
}

test.describe('VZ-01: Klick und Panel folgen der gemeinsamen Ziel-Suche (4T-002935)', () => {
  test('fehlendes Ziel meldet, Bild und PDF öffnen als Anlage, spitze Klammern öffnen das Dokument', async () => {
    const dir = machVerzeichnis();
    const start = path.join(dir, 'Start.md');
    // Bereich zuerst binden, dann das Dokument öffnen (Helfer-Kommentar an
    // oeffneDokumentImFenster): `[[bild]]` ohne Endung findet erst die
    // Namens-Suche im Index des Bereichs.
    const { app, page, userData } = await launchApp();
    try {
      await expect
        .poll(async () => {
          const r = await page.evaluate((p) => window.api.openAreaPath(p), dir);
          return !!(r && r.ok !== false);
        })
        .toBe(true);
      await expect.poll(() => page.title()).toContain('(Bereich');
      await oeffneDokumentImFenster(app, page, start);
      // Bereit ist der Index, wenn dieselbe Suche, die der Klick fragt, das
      // Bild über seinen Namen findet.
      await expect
        .poll(
          async () => {
            const r = await page.evaluate(
              (b) => window.api.resolveEmbedTarget(b, 'bild', 'verweis-name'),
              start,
            );
            return r && r.ok ? path.basename(r.path) : null;
          },
          { timeout: 20000 },
        )
        .toBe('bild.png');
      await fangeOeffnenAb(app);
      await expect(page.locator(SEL.tabs0)).toHaveCount(1);

      // Gruppe 4: Klick in der Lese-Ansicht auf ein fehlendes Ziel meldet.
      await page.locator(`${BODY} a.wikilink`, { hasText: /^Fehlt$/ }).click();
      await erwarteMeldung(page);
      await page.locator(`${BODY} a[href="fehlt.md"]`).click();
      await erwarteMeldung(page);
      await expect(page.locator(SEL.tabs0)).toHaveCount(1);

      // Gruppe 7: `[[bild]]` öffnet das Bild als Anlage, keinen Reiter.
      await page.locator(`${BODY} a.wikilink`, { hasText: /^bild$/ }).click();
      await expect
        .poll(() => geoeffnete(app), { timeout: 5000 })
        .toEqual([path.join(dir, 'bild.png')]);
      await expect(page.locator(SEL.tabs0)).toHaveCount(1);

      // Gruppen 5 und 6: das Panel «Ausgehende Verweise».
      await page.locator('#btn-outgoing-links').click();
      const panel = page.locator(`${P0.paneGroup} .sidebar-outgoing`);
      await expect(panel).toBeVisible();
      const eintrag = (ziel) =>
        panel.locator('.outgoing-entry').filter({
          has: page.locator('.outgoing-target', { hasText: ziel }),
        });

      await eintrag(/^doc\.pdf$/).click();
      await expect
        .poll(async () => (await geoeffnete(app)).slice(1), { timeout: 5000 })
        .toEqual([path.join(dir, 'doc.pdf')]);
      await eintrag(/^bild\.png$/).click();
      await expect
        .poll(async () => (await geoeffnete(app)).slice(2), { timeout: 5000 })
        .toEqual([path.join(dir, 'bild.png')]);
      await eintrag(/^Fehlt$/).click();
      await erwarteMeldung(page);
      await expect(page.locator(SEL.tabs0)).toHaveCount(1);

      await eintrag(/^Leer Zeichen\.md$/).click();
      await expect(page.locator(SEL.activeTab0)).toContainText('Leer Zeichen');
      expect(await geoeffnete(app)).toHaveLength(3);
    } finally {
      await closeApp(app, userData, { force: true });
      raeumeAuf(dir);
    }
  });
});

test.describe('VZ-02: Gruppe 8, Markdown-Sprung auf einen Block-Anker (4T-002935)', () => {
  test('Markdown- und Wiki-Sprung auf ^name in Lese- und Live-Ansicht', async () => {
    const dir = machVerzeichnis();
    const datei = path.join(dir, 'Sprung.md');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await warteAufDateiArgument(page, datei);

      // Lese-Ansicht.
      const ziel = page.locator(`${BODY} [id="ziel"]`);
      await expect(ziel).toHaveCount(1);
      await expect(ziel).not.toBeInViewport();
      const md = page.locator(`${BODY} a`, { hasText: 'Markdown-Sprung' });
      const hrefMd = await md.getAttribute('href');
      await md.click();
      await expect(ziel, `Lese-Ansicht, Markdown-Sprung (href ${hrefMd})`).toBeInViewport({
        timeout: 3000,
      });
      await nachOben(ziel);
      await expect(ziel).not.toBeInViewport();
      const wiki = page.locator(`${BODY} a.wikilink`, { hasText: 'Wiki-Sprung' });
      const hrefWiki = await wiki.getAttribute('href');
      await wiki.click();
      await expect(ziel, `Lese-Ansicht, Wiki-Sprung (href ${hrefWiki})`).toBeInViewport({
        timeout: 3000,
      });

      // Live-Ansicht: Gemessen wird die Zeile der Schreibmarke.
      await page.locator(SEL.viewBtn('live')).click();
      const inhalt = page.locator(P0.editorContent);
      await inhalt.focus();
      await page.keyboard.press('Control+Home');
      await expect.poll(() => marke(page)).toBe(1);
      const liveMd = page.locator(`${P0.editorContent} [data-live-link-href]`, {
        hasText: 'Markdown-Sprung',
      });
      const liveHrefMd = await liveMd.getAttribute('data-live-link-href');
      await liveMd.click();
      await expect
        .poll(() => marke(page), {
          message: `Live-Ansicht, Markdown-Sprung (href ${liveHrefMd})`,
          timeout: 3000,
        })
        .toBe(ZIEL_ZEILE);
      await inhalt.focus();
      await page.keyboard.press('Control+Home');
      await expect.poll(() => marke(page)).toBe(1);
      const liveWiki = page.locator(`${P0.editorContent} [data-live-link-href]`, {
        hasText: 'Wiki-Sprung',
      });
      const liveHrefWiki = await liveWiki.getAttribute('data-live-link-href');
      await liveWiki.click();
      await expect
        .poll(() => marke(page), {
          message: `Live-Ansicht, Wiki-Sprung (href ${liveHrefWiki})`,
          timeout: 3000,
        })
        .toBe(ZIEL_ZEILE);
    } finally {
      await closeApp(app, userData, { force: true });
      raeumeAuf(dir);
    }
  });
});
