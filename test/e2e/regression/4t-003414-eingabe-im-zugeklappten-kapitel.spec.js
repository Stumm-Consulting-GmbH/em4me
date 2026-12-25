// 4T-003414 (Bündel 3E-000493): Regressions-Prüfung zur Eingabe in einem
// zugeklappten Kapitel an der laufenden Anwendung, Ansichten «Quelltext» und
// «Live».
//
// **Anlass.** Prüfpunkt S9 der Bildschirm-Prüfpunkte für Fehler-Release 2:
// Schreibmarke in einem Kapitel, Kapitel über das Dreieck am linken Rand
// zuklappen, Reiter wechseln und zurück, tippen. Der Text landete am Ende der
// letzten Zeile des zugeklappten Kapitels statt an der Schreibmarke, die
// Zeichen standen rückwärts, und das Kapitel blieb zu.
//
// **Entschiedenes Verhalten** (Steuerung, 2026-12-23): Das Kapitel bleibt nach
// dem Reiterwechsel zu. Gibt der Anwender etwas ein, während die Schreibmarke
// in einem zugeklappten Bereich steht, klappt dieser zuerst auf, und die
// Eingabe steht an der Schreibmarke. Eingabe heißt Tippen, Eingabetaste,
// Rückschritt, Entf und Einfügen. Steht die Schreibmarke außerhalb (vor dem
// Kapitel, am Ende der Überschrift), bleibt das Kapitel zu.
//
// **Fälle je Ansicht.** (a) Marke im Kapitel, Reiterwechsel, je Eingabe-Art;
// (b) dasselbe ohne Reiterwechsel; (c) Marke vor dem Kapitel und am Ende der
// Überschrift; (d) nach dem Reiterwechsel ohne Eingabe bleibt das Kapitel zu;
// (e) allein mit Maus und Tastatur: Klick in den Text, Klick auf das Dreieck,
// tippen; (f) nach dem Reiterwechsel gibt der Klick auf das Dreieck den Fokus.
//
// **Fokus.** Nach dem Klick auf den Reiter hat der Editor keinen Tastatur-
// Fokus. Der Fall holt ihn über die Editor-Sicht zurück, ohne die
// Schreibmarke zu versetzen; ein Klick in den Text setzte sie neu. Dabei blieb
// verborgen, dass schon der Klick auf das Dreieck den Fokus wegnahm (Abnahme von
// Fehler-Release 2, 2026-12-24). (e) und (f) fassen den Fokus deshalb nie über
// die Editor-Sicht an.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const PANE = '.pane-group[data-pane="0"]';
const CONTENT = `${PANE} .pane-source .cm-content`;
const SCROLLER = `${PANE} .pane-source .cm-scroller`;
const PLATZHALTER = `${PANE} .cm-foldPlaceholder`;
const KOPF_ZEILE = 4;
const SPUR = `${PANE} .cm-headingGutter [data-fold-kind="heading"][data-fold-line="${KOPF_ZEILE}"]`;

// Zeile 3 steht vor der Überschrift, Zeile 4 ist die Überschrift von
// «Kapitel A», Zeile 8 liegt im Kapitel.
const ERSTES = [
  '# Titel', // 1
  '', // 2
  'Vorlauf-Zeile.', // 3
  '## Kapitel A', // 4
  '', // 5
  'Inhalt A, Zeile 1.', // 6
  '', // 7
  'Inhalt A, Zeile 2.', // 8
  '', // 9
  'Inhalt A, Zeile 3.', // 10
  '', // 11
  '## Kapitel B', // 12
  '', // 13
  'Inhalt B, Zeile 1.', // 14
  '',
].join('\n');
const ZWEITES = ['# Zweites', '', 'Anderer Text.', ''].join('\n');
const EINGEFUEGT = 'Eingefügt-S9';

// Je Eingabe-Art: was gedrückt wird und welcher Text danach erwartet ist,
// ausgehend von der Schreibmarke `pos`.
const EINGABEN = {
  tippen: {
    druecke: (page) => page.keyboard.type('QQS9b'),
    erwartet: (t, pos) => [t.slice(0, pos) + 'QQS9b' + t.slice(pos), pos + 5],
  },
  eingabetaste: {
    druecke: (page) => page.keyboard.press('Enter'),
    erwartet: (t, pos) => [t.slice(0, pos) + '\n' + t.slice(pos), pos + 1],
  },
  rueckschritt: {
    druecke: (page) => page.keyboard.press('Backspace'),
    erwartet: (t, pos) => [t.slice(0, pos - 1) + t.slice(pos), pos - 1],
  },
  entf: {
    druecke: (page) => page.keyboard.press('Delete'),
    erwartet: (t, pos) => [t.slice(0, pos) + t.slice(pos + 1), pos],
  },
  einfuegen: {
    druecke: async (page, app) => {
      await hauptSenden(app, ({ clipboard }, s) => clipboard.writeText(s), EINGEFUEGT);
      await page.keyboard.press('Control+V');
    },
    erwartet: (t, pos) => [t.slice(0, pos) + EINGEFUEGT + t.slice(pos), pos + EINGEFUEGT.length],
  },
};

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

// Arbeitet auf der Editor-Sicht der ersten Spalte. `aktion`: «marke» setzt die
// Schreibmarke an das Ende von Zeile `n` und gibt den Fokus, «fokus» gibt nur
// den Fokus (die Schreibmarke bleibt), «zurueck» stellt den Ausgangstext her,
// «zustand» liest Text, Schreibmarke und Faltung.
async function editor(page, aktion, n) {
  return page.evaluate(
    ({ C, aktion, n, ausgang }) => {
      const inhalt = document.querySelector(C);
      let k = inhalt && (inhalt.cmTile || inhalt.cmView);
      while (k && k.parent) k = k.parent;
      const v = k && (k.view || (k.rootView && k.rootView.view));
      if (!v) return null;
      if (aktion === 'marke') {
        v.dispatch({ selection: { anchor: v.state.doc.line(n).to } });
        v.focus();
        return v.state.selection.main.head;
      }
      if (aktion === 'fokus') {
        v.focus();
        return v.hasFocus;
      }
      if (aktion === 'zurueck') {
        if (v.state.doc.toString() !== ausgang)
          v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: ausgang } });
        return true;
      }
      const sr = v.scrollDOM.getBoundingClientRect();
      const kapitelGezeichnet = [...v.contentDOM.querySelectorAll('.cm-line')].some((el) => {
        const r = el.getBoundingClientRect();
        return (
          el.textContent.includes('Inhalt A, Zeile 1') &&
          r.height > 0 &&
          r.bottom > sr.top + 1 &&
          r.top < sr.bottom - 1
        );
      });
      return {
        text: v.state.doc.toString(),
        head: v.state.selection.main.head,
        platzhalter: v.contentDOM.querySelectorAll('.cm-foldPlaceholder').length,
        fokus: v.hasFocus,
        kapitelGezeichnet,
      };
    },
    { C: CONTENT, aktion, n, ausgang: ERSTES },
  );
}

async function starte(modus, dir) {
  const eins = path.join(dir, 'Erstes.md');
  const zwei = path.join(dir, 'Zweites.md');
  fs.writeFileSync(eins, ERSTES, 'utf8');
  fs.writeFileSync(zwei, ZWEITES, 'utf8');
  const { app, page, userData } = await launchApp({ args: [eins, zwei] });
  await expect(page.locator(SEL.tabs0)).toHaveCount(2, { timeout: 20000 });
  await page.locator(SEL.tabs0).filter({ hasText: 'Erstes' }).click();
  await ansicht(app, modus);
  await expect(page.locator(SEL.editorContent0)).toBeVisible({ timeout: 20000 });
  await expect(page.locator(SCROLLER)).toBeVisible();
  // Ohne Bearbeitung ist der Editor schreibgeschützt.
  await page.locator(SEL.btnEdit).click();
  await expect(page.locator(`${PANE} .pane-source-editor`)).not.toHaveClass(/read-only/);
  return { app, page, userData };
}

// Direkt nach dem Start: Erst wenn das Dreieck auch nach kurzem Warten fehlt, ist
// der Rand aus. Ein Klick zu früh schaltete ihn ab.
async function zeigeRand(page) {
  const da = await page
    .locator(SPUR)
    .waitFor({ state: 'visible', timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (!da) await page.locator('#btn-fold-gutter').click();
  await expect(page.locator(SPUR)).toBeVisible();
}

// Schreibmarke an das Ende von Zeile `zeile`, Kapitel A über das Dreieck am
// Rand zuklappen, auf Wunsch Reiter wechseln und zurück, Fokus zurück.
async function vorbereiten(page, zeile, mitWechsel) {
  await editor(page, 'zurueck');
  await expect.poll(() => editor(page, 'zustand').then((z) => z.platzhalter)).toBe(0);
  const pos = await editor(page, 'marke', zeile);
  if (!(await page.locator(SPUR).isVisible())) await page.locator('#btn-fold-gutter').click();
  await page.locator(SPUR).click();
  await expect(page.locator(PLATZHALTER), 'Kapitel nach dem Zuklappen zu').toHaveCount(1);
  if (mitWechsel) {
    const reiter = (name) => page.locator(SEL.tabs0).filter({ hasText: name });
    await reiter('Zweites').click();
    await expect(page.locator(SEL.activeTab0)).toContainText('Zweites');
    await reiter('Erstes').click();
    await expect(page.locator(SEL.activeTab0)).toContainText('Erstes');
    await expect(page.locator(SCROLLER)).toBeVisible();
    await expect(page.locator(PLATZHALTER), 'Kapitel nach dem Reiterwechsel zu').toHaveCount(1);
  }
  await editor(page, 'fokus');
  const vorher = await editor(page, 'zustand');
  expect(vorher.head, 'Schreibmarke unverändert').toBe(pos);
  expect(vorher.platzhalter, 'Kapitel vor der Eingabe zu').toBe(1);
  return pos;
}

for (const modus of ['source', 'live']) {
  const name = modus === 'source' ? '«Quelltext»' : '«Live»';

  test.describe(`4T-003414: Eingabe im zugeklappten Kapitel, Ansicht ${name}`, () => {
    let dir;
    let lauf;
    test.beforeEach(async () => {
      // Die Frist gilt für Start und Fall zusammen; der Start der Anwendung
      // allein brauchte unter Last mehr als die Vorgabe von 60 s.
      test.setTimeout(180000);
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-3414-'));
      lauf = await starte(modus, dir);
    });
    test.afterEach(async () => {
      if (lauf) {
        // Ausgangstext herstellen, damit das Schließen nicht nach dem
        // Speichern fragt; force als zweite Sicherung.
        await editor(lauf.page, 'zurueck').catch(() => {});
        await closeApp(lauf.app, lauf.userData, { force: true });
      }
      lauf = null;
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    });

    for (const [fall, mitWechsel] of [
      ['(a) nach Reiterwechsel', true],
      ['(b) ohne Reiterwechsel', false],
    ]) {
      test(`${fall}: Eingabe klappt das Kapitel auf und steht an der Schreibmarke`, async () => {
        test.setTimeout(180000);
        const { app, page } = lauf;
        for (const [art, eingabe] of Object.entries(EINGABEN)) {
          const pos = await vorbereiten(page, 8, mitWechsel);
          await eingabe.druecke(page, app);
          const [text, head] = eingabe.erwartet(ERSTES, pos);
          await expect
            .poll(() => editor(page, 'zustand').then((z) => z.text), { message: `${art}: Text` })
            .toBe(text);
          const z = await editor(page, 'zustand');
          expect(z.head, `${art}: Schreibmarke`).toBe(head);
          expect(z.platzhalter, `${art}: Kapitel aufgeklappt`).toBe(0);
          expect(z.kapitelGezeichnet, `${art}: Kapitel gezeichnet`).toBe(true);
        }
      });
    }

    test('(c) Schreibmarke außerhalb: Kapitel bleibt zu, Eingabe an der Schreibmarke', async () => {
      test.setTimeout(180000);
      const { page } = lauf;
      for (const [lage, zeile] of [
        ['vor dem Kapitel', 3],
        ['am Ende der Überschrift', KOPF_ZEILE],
      ]) {
        const pos = await vorbereiten(page, zeile, true);
        await page.keyboard.type('QQS9c');
        const text = ERSTES.slice(0, pos) + 'QQS9c' + ERSTES.slice(pos);
        await expect
          .poll(() => editor(page, 'zustand').then((z) => z.text), { message: `${lage}: Text` })
          .toBe(text);
        const z = await editor(page, 'zustand');
        expect(z.head, `${lage}: Schreibmarke`).toBe(pos + 5);
        expect(z.platzhalter, `${lage}: Kapitel bleibt zu`).toBe(1);
        expect(z.kapitelGezeichnet, `${lage}: Kapitel nicht gezeichnet`).toBe(false);
      }
    });

    test('(d) nach dem Reiterwechsel ohne Eingabe bleibt das Kapitel zu', async () => {
      test.setTimeout(120000);
      const { page } = lauf;
      const pos = await vorbereiten(page, 8, true);
      await page.waitForTimeout(500);
      const z = await editor(page, 'zustand');
      expect(z.text).toBe(ERSTES);
      expect(z.head).toBe(pos);
      expect(z.platzhalter).toBe(1);
      expect(z.kapitelGezeichnet).toBe(false);
    });

    test('(e) nur Maus und Tastatur: nach dem Klick auf das Dreieck kommt Text an', async () => {
      test.setTimeout(180000);
      const { page } = lauf;
      await zeigeRand(page);
      for (const [lage, inhalt, zeile, offenDanach] of [
        ['im Kapitel', 'Inhalt A, Zeile 2.', 8, true],
        ['vor dem Kapitel', 'Vorlauf-Zeile.', 3, false],
      ]) {
        await editor(page, 'zurueck');
        await expect.poll(() => editor(page, 'zustand').then((z) => z.platzhalter)).toBe(0);
        await page.locator(`${CONTENT} .cm-line`).filter({ hasText: inhalt }).click();
        await page.keyboard.press('End');
        const pos = ERSTES.split('\n').slice(0, zeile).join('\n').length;
        await expect
          .poll(() => editor(page, 'zustand').then((z) => z.head), { message: `${lage}: Marke` })
          .toBe(pos);
        await page.locator(SPUR).click();
        await expect(page.locator(PLATZHALTER), `${lage}: Kapitel zu`).toHaveCount(1);
        const vorher = await editor(page, 'zustand');
        expect.soft(vorher.fokus, `${lage}: Fokus nach dem Klick im Editor`).toBe(true);
        expect(vorher.head, `${lage}: Schreibmarke unverändert`).toBe(pos);
        await page.keyboard.type('QQS9e');
        const text = ERSTES.slice(0, pos) + 'QQS9e' + ERSTES.slice(pos);
        await expect
          .poll(() => editor(page, 'zustand').then((z) => z.text), { message: `${lage}: Text` })
          .toBe(text);
        const z = await editor(page, 'zustand');
        expect(z.head, `${lage}: Schreibmarke`).toBe(pos + 5);
        expect(z.platzhalter, `${lage}: Kapitel nach der Eingabe`).toBe(offenDanach ? 0 : 1);
      }
    });

    test('(f) nach dem Reiterwechsel gibt der Klick auf das Dreieck den Fokus', async () => {
      test.setTimeout(180000);
      const { page } = lauf;
      await zeigeRand(page);
      await page.locator(`${CONTENT} .cm-line`).filter({ hasText: 'Inhalt A, Zeile 2.' }).click();
      await page.keyboard.press('End');
      const pos = ERSTES.split('\n').slice(0, 8).join('\n').length;
      await page.locator(SPUR).click();
      await expect(page.locator(PLATZHALTER)).toHaveCount(1);
      const reiter = (name) => page.locator(SEL.tabs0).filter({ hasText: name });
      await reiter('Zweites').click();
      await expect(page.locator(SEL.activeTab0)).toContainText('Zweites');
      await reiter('Erstes').click();
      await expect(page.locator(SEL.activeTab0)).toContainText('Erstes');
      await expect(page.locator(PLATZHALTER), 'nach dem Reiterwechsel zu').toHaveCount(1);
      // Der Klick klappt hier auf; getippt wird an der alten Schreibmarke.
      await page.locator(SPUR).click();
      await expect(page.locator(PLATZHALTER), 'nach dem Klick offen').toHaveCount(0);
      const vorher = await editor(page, 'zustand');
      expect.soft(vorher.fokus, 'Fokus nach dem Klick im Editor').toBe(true);
      expect(vorher.head, 'Schreibmarke unverändert').toBe(pos);
      await page.keyboard.type('QQS9f');
      await expect
        .poll(() => editor(page, 'zustand').then((z) => z.text))
        .toBe(ERSTES.slice(0, pos) + 'QQS9f' + ERSTES.slice(pos));
      expect((await editor(page, 'zustand')).head, 'Schreibmarke nach dem Text').toBe(pos + 5);
    });
  });
}
