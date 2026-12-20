// 4T-003207 (Bündel 3E-000494): Regressionstest zu Fehler Nr. 10, Ersetzen im
// Dokument mit eingeschalteter Ausdrucks-Deutung.
//
// **Herkunft.** Die Fälle stellten zuerst als Nachstell-Prüfdatei
// (nachstellen-fehler-10-ersetzen-regex.spec.js) das gemeldete Fehlverhalten
// fest: Ein Treffer mit Blick nach vorn wurde am herausgelösten Fund geprüft
// und scheiterte dort; «Ersetzen» tat still nichts, «Alle ersetzen» brach vor
// der ersten Stelle ab, auch für gewöhnliche Treffer. Ein Ausdruck, der auch
// leeren Text trifft, setzte seinen Ersatz doppelt ein. Mit der Behebung
// (Prüfung und Ersatz am ganzen Dokumenttext, `ersatzAmOrt` und
// `ersetzungenAmOrt` in src/renderer/modules/search/search.js) sind dieselben
// Abläufe zum Regressionstest geworden und erwarten das richtige Verhalten.
// Die Regel selbst prüft test/unit/renderer/such-ersetzen-dokument.test.js.
//
// **Geltungsbereich.** Der Dokument-Weg gilt für ein Dokument, das nicht in
// einem geöffneten Bereich liegt (`determineSearchScope` in search.js); im
// Bereich läuft das Ersetzen über den Kern. Die Fälle öffnen deshalb eine lose
// Datei über das Datei-Argument beim Start und binden keinen Bereich.
//
// **Vorbild** für Start, Bearbeiten-Modus und Ersetzen-Leiste:
// test/e2e/regression/4t-0171.spec.js, Fall R5-01 (Strg+H im Bearbeiten-Modus,
// `#search-replace`, `#btn-search-replace-all`). Der Schalter «Regulärer
// Ausdruck» ist `#btn-search-regex`; er trägt im eingeschalteten Zustand die
// Klasse `active`. Der Einzel-Knopf «Ersetzen» ist `#btn-search-replace`.
//
// Läuft nur abgeschirmt (Prüfmaschine oder Container), nie am Bildschirm des
// Rechners.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');

const SCHALTER_AUSDRUCK = '#btn-search-regex';
const ERSATZ_FELD = '#search-replace';
const KNOPF_ERSETZEN = '#btn-search-replace';
const KNOPF_ALLE = '#btn-search-replace-all';
const HINWEIS = '#statusbar-hint';

function legeDateiAn(inhalt) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-4t003207-'));
  const datei = path.join(dir, 'ersetzen.md');
  fs.writeFileSync(datei, inhalt, 'utf8');
  return { dir, datei };
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Temp-Rest ist unkritisch */
  }
}

// Der Text im Editor ohne die abschließenden Zeilenumbrüche der letzten,
// leeren Zeile.
async function editorText(page) {
  const text = await page.locator(SEL.editorContent0).innerText();
  return text.replace(/\n+$/, '');
}

// Quelltext-Ansicht, Bearbeiten-Modus, dann die Ersetzen-Leiste mit
// eingeschalteter Ausdrucks-Deutung, Suchausdruck und Ersatz.
async function ersetzenVorbereiten(page, muster, ersatz) {
  await expect(page.locator(SEL.tabs0).first()).toBeVisible();
  await page.locator(SEL.viewBtn('source')).click();
  await page.locator(SEL.btnEdit).click();
  await expect(page.locator(SEL.editorContent0)).toHaveAttribute('contenteditable', 'true');

  await page.keyboard.press('Control+h');
  await expect(page.locator(SEL.searchBar)).toBeVisible();
  const schalter = page.locator(SCHALTER_AUSDRUCK);
  await schalter.click();
  await expect(schalter).toHaveClass(/active/);
  await page.locator(SEL.searchInput).fill(muster);
  await page.locator(ERSATZ_FELD).fill(ersatz);
  await expect(page.locator(KNOPF_ERSETZEN)).toBeEnabled();
  await expect(page.locator(KNOPF_ALLE)).toBeEnabled();
}

test.describe('4T-003207: Ersetzen mit Ausdrucks-Deutung im Dokument ohne Bereich', () => {
  test('Fall a: einzelnes «Ersetzen» mit foo(?=bar) ersetzt den gezeigten Treffer', async () => {
    test.setTimeout(120000);
    const { dir, datei } = legeDateiAn('foobar foobaz\n');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await ersetzenVorbereiten(page, 'foo(?=bar)', 'X');
      await expect(page.locator(SEL.searchCount)).toHaveText('1 / 1');
      expect(await editorText(page)).toBe('foobar foobaz');

      await page.locator(KNOPF_ERSETZEN).click();

      await expect.poll(() => editorText(page)).toBe('Xbar foobaz');
      await expect(page.locator(SEL.dirtyTab0)).toHaveCount(1);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(dir);
    }
  });

  test('Fall b: «Alle ersetzen» mit foo(?=bar) ersetzt den Treffer und meldet eine Ersetzung', async () => {
    test.setTimeout(120000);
    const { dir, datei } = legeDateiAn('foobar foobaz\n');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await ersetzenVorbereiten(page, 'foo(?=bar)', 'X');
      await expect(page.locator(SEL.searchCount)).toHaveText('1 / 1');

      await page.locator(KNOPF_ALLE).click();

      await expect.poll(() => editorText(page)).toBe('Xbar foobaz');
      await expect(page.locator(HINWEIS)).toHaveText('1 Ersetzung');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(dir);
    }
  });

  test('Fall c: \\d* auf «123» setzt den Ersatz beim einzelnen «Ersetzen» einmal ein', async () => {
    test.setTimeout(120000);
    const { dir, datei } = legeDateiAn('123\n');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await ersetzenVorbereiten(page, '\\d*', 'X');
      // Die Suche überspringt leere Treffer und zeigt genau einen Treffer «123».
      await expect(page.locator(SEL.searchCount)).toHaveText('1 / 1');

      await page.locator(KNOPF_ERSETZEN).click();

      await expect.poll(() => editorText(page)).toBe('X');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(dir);
    }
  });

  // Ein Treffer mit Blick nach vorn und ein gewöhnlicher: Vorher brach der
  // ganze Lauf ab, und auch «baz» blieb stehen.
  test('Fall d: «Alle ersetzen» mit foo(?=bar)|baz ersetzt beide Treffer und meldet zwei', async () => {
    test.setTimeout(120000);
    const { dir, datei } = legeDateiAn('foobar foobaz\n');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await ersetzenVorbereiten(page, 'foo(?=bar)|baz', 'X');
      await expect(page.locator(SEL.searchCount)).toHaveText(/\/ 2$/);

      await page.locator(KNOPF_ALLE).click();

      await expect.poll(() => editorText(page)).toBe('Xbar fooX');
      await expect(page.locator(HINWEIS)).toHaveText('2 Ersetzungen');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(dir);
    }
  });

  test('Fall e: «Alle ersetzen» mit \\d* auf «123 45» setzt je Treffer den Ersatz einmal ein', async () => {
    test.setTimeout(120000);
    const { dir, datei } = legeDateiAn('123 45\n');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await ersetzenVorbereiten(page, '\\d*', 'X');
      await expect(page.locator(SEL.searchCount)).toHaveText(/\/ 2$/);

      await page.locator(KNOPF_ALLE).click();

      await expect.poll(() => editorText(page)).toBe('X X');
      await expect(page.locator(HINWEIS)).toHaveText('2 Ersetzungen');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(dir);
    }
  });
});
