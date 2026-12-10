// 4T-002807 (Bündel 3E-000463): Regressions-Spec zum Abnahme-Hinweis vom
// 2026-11-22 — in der Ansicht «Gerendert» stand das Kästchen «Übertragen»
// einer Aufgabe mit Unterpunkten weiter rechts als die übrigen Kästchen;
// zwischen Aufzählungspunkt und Kästchen blieb eine Lücke (Abnahme von
// 3E-000396, Bericht 001, Bild 23).
//
// **Warum gegen die echte Anwendung.** Es geht um die Lage im gesetzten Text,
// die nur ein Browser berechnet; jsdom kennt keine Zeilen-Kästen. Gemessen wird
// die linke Kante des Kästchens jeder Aufgabe, nicht ein Stilwert: Ein
// gesetzter Stilwert beweist nicht, dass die Darstellung ihm folgt.
//
// Je Liste (eng und locker) stehen eine gewöhnliche Aufgabe ohne und eine mit
// Unterpunkten und jeder der sieben erweiterten Status ohne und mit
// Unterpunkten; die Kästchen aller Aufgaben einer Liste stehen in einer Flucht
// mit dem gewöhnlichen Kästchen. Die Lagen stehen als Anmerkung «lagen» im
// Bericht.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, warteAufDateiArgument } = require('../helpers/app');
const { hauptSenden } = require('../helpers/haupt-zugriff');
const { SEL } = require('../helpers/selectors');

const STATUS = ['/', '-', '>', '?', '!', '*', '»'];

// Wörter je Aufgabe: `<Vorsilbe>Basis` und `<Vorsilbe>Sockel` sind die
// gewöhnlichen Aufgaben ohne und mit Unterpunkten, `<Vorsilbe>Ohne<n>` und
// `<Vorsilbe>Mit<n>` die Status-Aufgaben.
function liste(vorsilbe, locker) {
  const trenner = locker ? '\n' : '';
  const punkte = [
    `- [ ] ${vorsilbe}Basis Aufgabe\n`,
    `- [ ] ${vorsilbe}Sockel Aufgabe\n  - [x] Unterpunkt erledigt\n  - [ ] Unterpunkt offen\n`,
  ];
  STATUS.forEach((zeichen, i) => {
    punkte.push(`- [${zeichen}] ${vorsilbe}Ohne${i + 1} Aufgabe\n`);
    punkte.push(
      `- [${zeichen}] ${vorsilbe}Mit${i + 1} Aufgabe\n  - [${zeichen}] Unterpunkt mit Status\n  - Unterpunkt ohne Kästchen\n`,
    );
  });
  return punkte.join(trenner);
}

const DOKUMENT = [
  '# Kästchen in der Flucht',
  '',
  '## Enge Liste',
  '',
  liste('E', false),
  '## Lockere Liste',
  '',
  liste('L', true),
].join('\n');

function machVerzeichnis() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'scg-md-2807-flucht-'));
}

function raeumeAuf(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Temp-Rest ist unkritisch */
  }
}

async function zeigeGerendert(app) {
  await hauptSenden(
    app,
    ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win && !win.isDestroyed()) win.webContents.send('menu:viewChange', 'rendered');
    },
    null,
  );
}

// Linke Kante des Kästchens je Aufgabe, gefunden über das erste Wort ihres
// eigenen Textes (Text in Unterlisten und das Status-Zeichen zählen nicht);
// dazu Klasse, Innenabstand und Erst-Zeilen-Einzug des Punkts als Befund-Hilfe.
async function kastenKanten(page) {
  return await page.evaluate(() => {
    const body = document.querySelector('.pane-group[data-pane="0"] .pane-rendered .markdown-body');
    if (!body) return null;
    const ergebnis = {};
    const stile = {};
    for (const li of body.querySelectorAll('li.task-list-item')) {
      const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
      let wort = null;
      for (let k = walker.nextNode(); k; k = walker.nextNode()) {
        if (k.parentElement.closest('li') !== li) continue;
        if (k.parentElement.closest('.task-state-box')) continue;
        if (k.data.trim() === '') continue;
        wort = k.data.trim().split(/\s+/)[0];
        break;
      }
      if (!wort) continue;
      const kasten = li.querySelector(
        ':scope > label > input, :scope > p > label > input, :scope > .task-state-box, :scope > p > .task-state-box',
      );
      if (!kasten) continue;
      ergebnis[wort] = Math.round(kasten.getBoundingClientRect().left * 100) / 100;
      const stil = getComputedStyle(li);
      stile[wort] = `${li.className}|${stil.paddingLeft}|${stil.textIndent}`;
    }
    return { ergebnis, stile };
  });
}

test.describe('4T-002807: Kästchen von Aufgaben mit Unterpunkten in der Flucht (Abnahme 2026-11-22)', () => {
  test('jedes Status-Kästchen steht mit und ohne Unterpunkte in der Flucht des gewöhnlichen Kästchens', async () => {
    const dir = machVerzeichnis();
    const datei = path.join(dir, 'Kästchen.md');
    fs.writeFileSync(datei, DOKUMENT, 'utf8');
    const { app, page, userData } = await launchApp({ args: [datei] });
    try {
      await warteAufDateiArgument(page, datei);
      await expect(page.locator(SEL.tabs0).first()).toBeVisible();
      await zeigeGerendert(app);
      const woerter = (vorsilbe) => {
        const liste = [`${vorsilbe}Sockel`];
        STATUS.forEach((_, i) => liste.push(`${vorsilbe}Ohne${i + 1}`, `${vorsilbe}Mit${i + 1}`));
        return liste;
      };
      const alle = ['E', 'L'].flatMap((v) => [`${v}Basis`, ...woerter(v)]);
      let messung = null;
      await expect
        .poll(async () => {
          messung = await kastenKanten(page);
          return messung ? alle.filter((w) => !(w in messung.ergebnis)) : alle;
        })
        .toEqual([]);
      const kanten = messung.ergebnis;
      const protokoll = JSON.stringify(kanten);
      test.info().annotations.push({ type: 'lagen', description: protokoll });
      test.info().annotations.push({ type: 'stile', description: JSON.stringify(messung.stile) });

      for (const vorsilbe of ['E', 'L']) {
        const basis = kanten[`${vorsilbe}Basis`];
        for (const wort of woerter(vorsilbe)) {
          expect(Math.abs(kanten[wort] - basis), `${wort}: ${protokoll}`).toBeLessThanOrEqual(1);
        }
      }
    } finally {
      await closeApp(app, userData, { force: true });
      raeumeAuf(dir);
    }
  });
});
