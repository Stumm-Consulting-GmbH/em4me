// 4T-001801 (Epic 3E-000498): Blöcke der Live-Darstellung, die nach dem
// Einhängen höher oder niedriger werden, melden das dem Editor.
//
// **Was geprüft wird.** Je betroffenem Inhalt ein Dokument mit dem Block oben
// und einer Marker-Zeile darunter. Die Auswahl wird in der Quelltext-Ansicht
// unter dem Block gesetzt, danach wechselt die Ansicht nach «Live»; der Block
// wird eingehängt und ändert seine Höhe (Befüllung) oder, beim Canvas-Block,
// nach einem Klick auf den Klapp-Griff. Geprüft wird nach stabiler Höhe und
// **ohne weitere Editor-Aktivität**: der Abstand der Marker-Zeile im DOM zur
// Lage, die der Editor für sie führt (`modellAbstand`, Sollwert 0), dazu
// Auswahl-Rechteck (Sollwert 2,00 px) und Zeilennummer (Sollwert 0) wie in
// FM-04. Je Fall eine frische Instanz, weil jede spätere Editor-Aktivität den
// Versatz von selbst heilt (Befund aus FM-04).
//
// **Herkunft der Fälle.** Die Datei war zuerst die Mess-Datei der Aufgabe:
// zwölf Kandidaten, je im kurzen und im langen Dokument, gemessen an der
// gebauten Programmdatei am 2026-12-22. Betroffen waren die ersten sieben
// Inhalte unten, alle im kurzen Dokument; ihr Versatz vor der Behebung steht je Fall
// in `vorher`. Im langen Dokument lag jeder Kandidat bei 0,00 px, deshalb
// bleibt nur die kurze Vorlage. Ohne Versatz gemessen und deshalb hier nicht
// mehr geführt: Mermaid-Diagramm, Fehlerkasten, Bild, Skript mit einer Zeile
// und Tabelle mit Bild. Die Datentabelle lag beim Einhängen ebenfalls bei
// 0,00 px; versetzt ist sie erst nach dem Öffnen ihrer Filter-Zeile, gemessen
// am Quellstand am 2026-12-24, und ist deshalb der achte Fall. Die Werte stehen im Lösungs-Kapitel der
// Aufgabe, ihre Gegenprobe in
// `test/unit/renderer/live-block-hoehen-bestand.test.js`.
//
// **Rot vor der Behebung.** Ohne den Anschluss in `MarkdownBlockWidget`
// (`src/renderer/modules/live/live-widget-render.js`) liegt jeder Fall um den
// Wert in `vorher` neben der Zeile. Die Zeile `MESSUNG <Inhalt> <Wert> px`
// steht vor den Erwartungen in der Ausgabe, damit der Wert auch im roten Fall
// gelesen werden kann.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');
const {
  SOLL_AUSWAHL,
  TOLERANZ,
  installiereWidgetMessung,
  messeWidgetLage,
} = require('../helpers/widget-hoehe-messung');

const MARKER = 'Absatz unter dem gemessenen Block.';
// Zeilen nach der Marker-Zeile: kurz wie der Modul-Kopf von
// live-widget-hoehe.js (12 Zeilen).
const FUELL = 6;
// Ruhe-Zeit, über die die Widget-Höhe unverändert stehen muss. Länger als in
// FM-04, weil die Befüllungen asynchron und ohne festes Ende-Zeichen kommen.
const RUHE_MS = 1200;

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

// Die betroffenen Inhalte. `widget`: Selektor des Widget-Wurzelelements in der
// Quelltext-Fläche; `bereit`: Selektor, der im Widget stehen muss, bevor auf
// Ruhe gewartet wird (bei `ereignisse` steht er schon beim Einhängen und
// belegt die Befüllung nicht); `klapp`: Klick auf dieses Element als Auslöser
// der Höhenänderung, nur diese Fälle verlangen sie ausdrücklich; `vorher`:
// Versatz der Marker-Zeile vor der Behebung, gemessen an der gebauten
// Programmdatei, bei der Datentabelle am Quellstand im Container.
const INHALTE = [
  {
    name: 'abfrage',
    vorher: '114,14 px',
    block: ['```perspective-query', 'LIST TASKS', '```'],
    widget: '.cm-live-block:has(.perspective-query)',
    bereit: '.perspective-query-task-desc',
  },
  {
    // Skript mit mehrzeiliger Ausgabe (Liste und Tabelle). Ein Skript mit
    // einer Textzeile ist so hoch wie seine Status-Zeile und zeigte keinen
    // Versatz.
    name: 'skript-mehrzeilig',
    vorher: '295,25 px',
    block: [
      '```perspective-script',
      "pq.list(['Eins', 'Zwei', 'Drei', 'Vier', 'Fünf', 'Sechs']);",
      "pq.table(['Name', 'Wert'], [['Alpha', '1'], ['Beta', '2'], ['Gamma', '3']]);",
      '```',
    ],
    widget: '.cm-live-block:has(.perspective-script)',
    bereit: 'table',
    settings: { language: 'de', scripts: { run: true } },
  },
  {
    name: 'journal-navigation',
    vorher: '19,19 px',
    block: ['```perspective-journal-nav', '```'],
    widget: '.cm-live-block:has(.perspective-journal-nav)',
    bereit: '.journal-nav-hint',
  },
  {
    name: 'journal-zeitleiste',
    vorher: '19,19 px',
    block: ['```perspective-journal-timeline', 'mode: week', '```'],
    widget: '.cm-live-block:has(.perspective-journal-timeline)',
    bereit: '.journal-timeline-hint',
  },
  {
    name: 'dashboard',
    vorher: '159,50 px',
    block: [
      '```perspective-dashboard',
      '!kachel kennzahl titel="Anzahl"',
      'LIST TASKS',
      '!kachel tabelle titel="Aufgaben"',
      'LIST TASKS',
      '```',
    ],
    widget: '.cm-live-block:has(.perspective-dashboard)',
    // Beide Kacheln befüllt: die Zahl und die Aufgaben (als Liste, weil die
    // Darstellungsform «tabelle» zu dieser Abfrage nicht passt).
    bereit:
      '.perspective-dashboard:has(.dashboard-kennzahl-wert):has(.dashboard-kachel-tabelle .perspective-query-task)',
  },
  {
    name: 'canvas-block',
    vorher: '−75,37 px nach dem Zuklappen',
    block: [
      '```perspective-canvas',
      '!karte k1 x=0 y=0 b=220 h=120',
      'Zielbild',
      '!karte k2 x=300 y=0 b=220 h=120',
      'Umsetzung',
      '```',
    ],
    widget: '.cm-live-block:has(.perspective-canvas)',
    bereit: '.canvas-block-klappen',
    klapp: '.canvas-block-klappen',
  },
  {
    name: 'ereignisse',
    vorher: '38,09 px',
    block: [
      '```perspective-events',
      '| 2020-01-01 | | Projektstart Alpha | projekt | Notiz eins | | | | |',
      '| 1990-03-10 | | Geburtstag Anna | geburtstag | | x | | | |',
      '```',
    ],
    widget: '.cm-live-block:has(.perspective-events)',
    bereit: '.pev-table',
  },
  {
    // Die Datentabelle steht beim Einhängen in voller Höhe (0,00 px gemessen);
    // sie wächst erst, wenn der Anwender ihre Filter-Zeile öffnet.
    name: 'datentabelle-filter',
    vorher: '30,39 px nach dem Öffnen der Filter-Zeile',
    block: [
      '```perspective-datatable',
      'columns: Name:text, Betrag:number(2)',
      '| Alpha | 12.50 |',
      '| Beta | 3 |',
      '```',
    ],
    widget: '.cm-live-block:has(.perspective-datatable)',
    bereit: '.pdt-filter-toggle',
    klapp: '.pdt-filter-toggle',
  },
];

function legeDokumentAn(inhalt) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-blockhoehe-'));
  const zeilen = ['# Messung', '', ...inhalt.block, '', MARKER];
  for (let i = 1; i <= FUELL; i++) zeilen.push(`Füllzeile ${i} unter dem Block.`);
  const doc = path.join(dir, 'Messung.md');
  fs.writeFileSync(doc, zeilen.join('\n') + '\n', 'utf8');
  // Material für Abfrage und Dashboard.
  fs.writeFileSync(
    path.join(dir, 'Aufgaben.md'),
    '# Aufgaben\n\n- [ ] Alpha\n- [ ] Beta\n- [ ] Gamma\n- [ ] Delta\n',
    'utf8',
  );
  return { dir, doc };
}

function raeumeAuf(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Rest im Temp-Ordner ist unkritisch */
  }
}

// Wartet, bis der Bereit-Selektor im Widget steht, und danach, bis die Höhe
// RUHE_MS lang unverändert steht. Keine Editor-Aktivität: allein
// Lese-Zugriffe auf das DOM.
async function warteAufRuhe(page, inhalt, pane) {
  await expect
    .poll(
      () =>
        page.evaluate(
          ([P, W, B]) => {
            const w = document.querySelector(P + ' ' + W);
            if (!w) return false;
            return Boolean(w.querySelector(B));
          },
          [pane, inhalt.widget, inhalt.bereit],
        ),
      { timeout: 20000 },
    )
    .toBe(true);
  let seit = Date.now();
  let vorige = await page.evaluate(() => window.__fmHoehe());
  await expect
    .poll(
      async () => {
        const h = await page.evaluate(() => window.__fmHoehe());
        if (h === null || vorige === null || Math.abs(h - vorige) >= 0.01) seit = Date.now();
        vorige = h;
        return Date.now() - seit >= RUHE_MS;
      },
      { timeout: 20000, intervals: [100] },
    )
    .toBe(true);
  return vorige;
}

function protokolliere(inhalt, mess, extra) {
  const wert = mess.modellAbstand === null ? 'n/a' : mess.modellAbstand.toFixed(2);
  const auswahl =
    mess.auswahlAbstand === null ? 'n/a' : (mess.auswahlAbstand - SOLL_AUSWAHL).toFixed(2);
  const nummer = mess.nummerAbstand === null ? 'n/a' : mess.nummerAbstand.toFixed(2);
  console.log(
    `MESSUNG ${inhalt.name} ${wert} px (auswahl ${auswahl} px, nummer ${nummer} px, ` +
      `widget ${mess.widgetHoehe} px, inhalt ${mess.inhaltsHoehe} px${extra})`,
  );
}

// Der ruhende Zustand wie in FM-04: Die Zeile liegt, wo der Editor sie führt,
// und alles, was auf Zeilen zeigt, liegt an seiner Zeile.
function erwarteInDeckung(mess) {
  expect(mess.modellAbstand, 'Zeile gegen Höhen-Modell').not.toBeNull();
  expect(Math.abs(mess.modellAbstand), 'Zeile gegen Höhen-Modell').toBeLessThan(TOLERANZ);
  expect(mess.auswahlAnzahl, 'Auswahl ist gezeichnet').toBeGreaterThan(0);
  expect(Math.abs(mess.auswahlAbstand - SOLL_AUSWAHL), 'Auswahl gegen Zeile').toBeLessThan(
    TOLERANZ,
  );
  expect(mess.nummerAbstand, 'Zeilennummer ist gezeichnet').not.toBeNull();
  expect(Math.abs(mess.nummerAbstand), 'Zeilennummer gegen Zeile').toBeLessThan(TOLERANZ);
}

async function pruefeInhalt(inhalt) {
  const { dir, doc } = legeDokumentAn(inhalt);
  const pane = SEL.paneSource0;
  const { app, page, userData } = await launchApp({
    args: [doc],
    ...(inhalt.settings ? { settings: inhalt.settings } : {}),
  });
  try {
    await expect(page.locator(SEL.tabs0).first()).toBeVisible();
    // Quelltext-Ansicht: Zeilennummern an, Auswahl unter dem Block setzen.
    await sendMenuChannel(app, 'menu:viewChange', 'source');
    await expect(page.locator(SEL.editorContent0)).toBeVisible();
    await installiereWidgetMessung(page, pane, inhalt.widget);
    if ((await page.locator(`${pane} .cm-lineNumbers`).count()) === 0) {
      await page.locator('#btn-numbers').click();
    }
    await expect(page.locator(`${pane} .cm-lineNumbers`)).toHaveCount(1);
    await page.locator(SEL.editorContent0).click({ position: { x: 20, y: 20 } });
    const zeilenNummer = await page.evaluate((marker) => {
      const view = window.__fmView();
      const d = view.state.doc;
      let ziel = -1;
      for (let i = 1; i <= d.lines; i++) {
        if (d.line(i).text.includes(marker)) {
          ziel = i;
          break;
        }
      }
      view.dispatch({
        selection: { anchor: d.line(ziel).from, head: d.line(Math.min(ziel + 3, d.lines)).to },
      });
      view.focus();
      return ziel;
    }, MARKER);
    expect(zeilenNummer).toBeGreaterThan(0);

    // Nach «Live»: der Block wird eingehängt; danach nur noch lesen.
    await sendMenuChannel(app, 'menu:viewChange', 'live');
    await expect(page.locator(`${pane} ${inhalt.widget}`).first()).toBeVisible({
      timeout: 20000,
    });
    await warteAufRuhe(page, inhalt, pane);
    let vorKlapp = null;
    if (inhalt.klapp) {
      vorKlapp = await messeWidgetLage(page, MARKER, zeilenNummer);
      await page.locator(`${pane} ${inhalt.widget} ${inhalt.klapp}`).first().click();
      await warteAufRuhe(page, inhalt, pane);
    }
    const mess = await messeWidgetLage(page, MARKER, zeilenNummer);
    // Textauszug des Widgets: belegt, welchen Zustand die Prüfung gesehen hat
    // (etwa Ergebnis oder Hinweis eines Blocks ohne Material).
    const auszug = await page.evaluate(
      ([P, W]) => {
        const w = document.querySelector(P + ' ' + W);
        return w ? w.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
      },
      [pane, inhalt.widget],
    );
    const klappText = vorKlapp
      ? `, vor dem Klappen widget ${vorKlapp.widgetHoehe} px, inhalt ${vorKlapp.inhaltsHoehe} px`
      : '';
    protokolliere(inhalt, mess, `${klappText}, text «${auszug}»`);

    erwarteInDeckung(mess);
    if (vorKlapp) {
      // Der Klick hat die Höhe geändert, sonst sagt der Fall nichts aus; und
      // das Inhalts-Maß des Editors ist um denselben Betrag mitgegangen.
      const widgetDelta = mess.widgetHoehe - vorKlapp.widgetHoehe;
      expect(Math.abs(widgetDelta), 'Klapp-Griff ändert die Höhe').toBeGreaterThan(1);
      expect(
        Math.abs(mess.inhaltsHoehe - vorKlapp.inhaltsHoehe - widgetDelta),
        'Inhalts-Maß des Editors folgt der Höhe des Widgets',
      ).toBeLessThan(TOLERANZ);
    }
  } finally {
    await closeApp(app, userData, { force: true });
    raeumeAuf(dir);
  }
}

test.describe('Live-Block-Höhen: Zeile, Auswahl und Zeilennummer bleiben in Deckung (4T-001801)', () => {
  // Zeitgrenze je Fall 120 s statt der 60 s der Konfiguration: Im Lauf der
  // Prüfmaschine vom 2026-12-22 brauchten einzelne Fälle dieser Datei in einer
  // langsamen Phase bis zu 43 s, einer lief in die Grenze von 60 s.
  test.describe.configure({ timeout: 120_000 });
  for (const inhalt of INHALTE) {
    test(`${inhalt.name} (vor der Behebung ${inhalt.vorher})`, async () => {
      await pruefeInhalt(inhalt);
    });
  }
});
