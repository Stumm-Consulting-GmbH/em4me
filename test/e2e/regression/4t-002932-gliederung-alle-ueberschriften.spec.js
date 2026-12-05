// 4T-002932 (Epic 3E-000454): Regressions-Prüfung zur Gliederung, die nach einer
// Änderung der Datei von außen Überschriften verlor.
//
// **Anlass.** Der Auftraggeber meldete am 2026-11-26 eine lange Notiz, deren
// Gliederung in der Lese-Ansicht nach der siebten Überschrift endete. Nachgestellt
// war der Fehler nur bei gedrosselter Rechenleistung: Beim Neuladen zerlegt der
// Editor zunächst nur, was in sein kurzes Zeitfenster passt. Den Rest holte er
// erst in einem späteren Schritt ohne Text-Änderung nach, und die Gliederung
// zeichnete nur bei Text-Änderungen neu. Ohne Fokus im Editor, in der
// Lese-Ansicht also immer, blieb die Zerlegung zudem stehen, sobald ihr
// Zeit-Budget verbraucht war.
//
// **Was der Fall tut.** Er öffnet eine Notiz im gemeldeten Aufbau (21
// Überschriften, rund 63.000 Zeichen, Absätze von 3.000 Zeichen in einer Zeile)
// in der Lese-Ansicht mit eingeblendeter Gliederung, drosselt die Rechenleistung
// zwanzigfach und ändert die Datei von außen. Nach jeder Änderung muss die
// Gliederung wieder alle 21 Überschriften zeigen (AK1). Danach verbraucht er das
// Zeit-Budget der Hintergrund-Zerlegung des Editors und ändert die Datei ein
// weiteres Mal; auch dann kommt die Gliederung ohne Zutun auf 21 (AK2).
//
// **Rot-Probe.** Am Stand vor der Behebung zeigte die Gliederung bei
// zwanzigfacher Drosselung nach der ersten Änderung 11 bis 14 Einträge und kam
// ohne weitere Text-Änderung nicht mehr auf 21.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const SOLL = 21;
const EINTRAG = '.pane-group[data-pane="0"] .outline-tree .outline-entry';
// Wartezeit je Schritt unter zwanzigfacher Drosselung (4T-003036). Gemessen am
// 2026-12-03 in der Windows-Prüfmaschine: Die Ansicht folgt einer Änderung nach
// 6 bis 19 Sekunden, die Gliederung kommt nach 13 bis 41 Sekunden auf 21; bei
// voller Rechenleistung nach rund einer Sekunde. Die frühere Grenze von 30
// Sekunden lag mitten in dieser Streuung. Die Grenze ist eine Überbrückung,
// keine bemessene Toleranz: Am 2026-11-29 brauchte der ganze Fall 12 Sekunden,
// während die übrigen Fälle der Maschine seither schneller wurden; die
// Drosselung selbst wirkt stärker (Befund-Eingang 3E-000156, Zeile vom
// 2026-12-03). Für AK2 bleibt die Aussage scharf, weil sich das Zeit-Budget
// der Zerlegung ohne Fokus nie wieder auffüllt (@codemirror/language); für AK1
// ist das abgeleitet und mit dieser Grenze nicht gemessen, die Rot-Probe oben
// lief mit 30 Sekunden.
const WARTEN_GEDROSSELT = 120000;

// Notiz im gemeldeten Aufbau. Die Marke im ersten Absatz zeigt, dass die
// Lese-Ansicht die geänderte Fassung gesetzt hat.
function baueDatei(marke) {
  const teile = ['# Anstehend', '', `Marke ${marke}`, ''];
  for (let k = 1; k < SOLL; k++) {
    teile.push(`### Kapitel ${String(k).padStart(2, '0')}`, '');
    const satz = `Absatz ${k} mit Marke ${marke}, eine lange Zeile ohne Umbruch. `;
    teile.push(satz.repeat(Math.ceil(3000 / satz.length)), '');
  }
  return teile.join('\n');
}

const eintraege = (page) => page.locator(EINTRAG).count();

// Verbraucht das Zeit-Budget der Hintergrund-Zerlegung des Editors. Der Zähler
// liegt in einem Erweiterungs-Baustein von CodeMirror, der von außen nicht
// erreichbar ist; der Fall sucht ihn über seine beiden Felder. Ohne Fokus
// beginnt die Zerlegung danach keinen neuen Zeitabschnitt mehr.
// Abhängig vom Innenleben von CodeMirror (@codemirror/view: `cmTile`/`cmView`,
// `rootView`, `plugins`; @codemirror/language: `chunkBudget`, `chunkEnd`).
// Nach einem Versions-Wechsel scheitert der Fall mit der Meldung dieser
// Funktion statt still; dann hier die Felder nachziehen.
async function budgetVerbrauchen(page) {
  return page.evaluate(() => {
    const inhalt = document.querySelector('.pane-group[data-pane="0"] .pane-source .cm-content');
    let kachel = inhalt && (inhalt.cmTile || inhalt.cmView);
    while (kachel && kachel.parent) kachel = kachel.parent;
    const sicht = kachel && (kachel.view || (kachel.rootView && kachel.rootView.view));
    if (!sicht || !Array.isArray(sicht.plugins)) return 'Editor-Sicht nicht erreichbar';
    const arbeiter = sicht.plugins
      .map((p) => p && p.value)
      .find((w) => w && typeof w.chunkBudget === 'number' && typeof w.chunkEnd === 'number');
    if (!arbeiter) return 'Zerlegungs-Baustein nicht gefunden';
    arbeiter.chunkBudget = 0;
    arbeiter.chunkEnd = Date.now() + 30000;
    return 'verbraucht';
  });
}

test.describe('4T-002932: Gliederung nach Änderung von außen', () => {
  test('zeigt bei gedrosselter Rechenleistung alle Überschriften, auch mit verbrauchtem Budget', async () => {
    // Über der Summe der Einzel-Wartezeiten (sechs Änderungen mit je zwei
    // Wartestellen zu 120 Sekunden, dazu Start und Vorlauf), damit im langsamen
    // Fall die Meldung des Schritts greift und nicht die Zeitgrenze des Falls.
    test.setTimeout(1600000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-2932-'));
    const datei = path.join(dir, 'anstehend.md');
    fs.writeFileSync(datei, baueDatei(0), 'utf8');
    const { app, page, userData } = await launchApp({ args: [datei] });
    let cdp = null;
    try {
      await expect(page.locator(SEL.tabs0)).toHaveCount(1, { timeout: 20000 });
      await hauptSenden(app, ({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows()[0];
        if (win && !win.isDestroyed()) win.webContents.send('menu:viewChange', 'rendered');
      });
      await expect(page.locator(SEL.markdownBody0)).toContainText('Marke 0', { timeout: 20000 });
      await page.locator('#btn-outline').click();
      await expect.poll(() => eintraege(page), { timeout: 20000 }).toBe(SOLL);

      cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
      let marke = 0;
      // AK1: gedrosselt, mehrere Änderungen von außen.
      for (let i = 1; i <= 5; i++) {
        marke++;
        fs.writeFileSync(datei, baueDatei(marke), 'utf8');
        await expect(page.locator(SEL.markdownBody0)).toContainText(`Marke ${marke}`, {
          timeout: WARTEN_GEDROSSELT,
        });
        await expect
          .poll(() => eintraege(page), {
            timeout: WARTEN_GEDROSSELT,
            message: `Gliederung nach Änderung ${i}`,
          })
          .toBe(SOLL);
      }
      // AK2: Zeit-Budget der Hintergrund-Zerlegung verbraucht, Editor ohne Fokus.
      expect(await budgetVerbrauchen(page)).toBe('verbraucht');
      marke++;
      fs.writeFileSync(datei, baueDatei(marke), 'utf8');
      await expect(page.locator(SEL.markdownBody0)).toContainText(`Marke ${marke}`, {
        timeout: WARTEN_GEDROSSELT,
      });
      await expect
        .poll(() => eintraege(page), {
          timeout: WARTEN_GEDROSSELT,
          message: 'Gliederung mit verbrauchtem Budget',
        })
        .toBe(SOLL);
    } finally {
      if (cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
      await closeApp(app, userData, { force: true });
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});
