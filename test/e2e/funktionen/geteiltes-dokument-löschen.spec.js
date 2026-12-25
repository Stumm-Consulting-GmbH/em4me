// Löschen eines geteilten Dokuments im Bereichs-Panel (4T-003216, AK4; Stories
// 4S-000846 und 4S-000756).
//
// GT-LOE-01: Ein sehr großes Dokument liegt als Haupt-Datei, zwei Folgeteile und
// Begleitdatei im Ordner und zeigt sich im Panel als eine Zeile. «Löschen» im
// Kontextmenü der Zeile bringt Haupt-Datei und beide Folgeteile in den
// Papierkorb; im Ordner bleibt keiner davon zurück. Die Begleitdatei bleibt wie
// bei jedem gelöschten Dokument liegen (von der Steuerung entschieden am
// 2026-12-18), die Nachbar-Datei bleibt unberührt.
//
// **Vor der Behebung rot, zur Bestätigung des Fehlerbilds.** Der Lösch-Weg
// (`area:trashFile` in src/main/ipc/areas.js, `verschiebeInPapierkorb` in
// src/main/documents/papierkorb.js) nimmt heute nur die Pflicht-Begleit-Dateien
// mit; die Folgeteile bleiben liegen und geraten später in ein
// gleichnamiges Dokument. Nach der Behebung ist der Fall der Nachweis.
//
// **Der Papierkorb im Prüfstand** ist ein Ordner neben dem Bereich: `shell.trashItem`
// wird im Haupt-Prozess durch ein Verschieben dorthin ersetzt, wie in DB-KAR-05
// (datenbank-kartei.spec.js). Gerufen wird es über denselben Weg wie im Betrieb,
// und sein Inhalt ist der angesehene «Inhalt des Papierkorbs». Die Lösch-Rückfrage
// wird wie in BP-08 (bereichs-panel.spec.js) mit «Löschen» beantwortet.
//
// Die Zusicherungen auf Ordner und Papierkorb sind weich, damit ein roter Lauf
// beide Listen nennt; der Fall legt sie zusätzlich als Anmerkung «messung» ab.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');
const { writePartLine, PART_SEP, PART_INFIX } = require('../../../src/shared/document-parts.js');

const BEREICH = '.pane-group[data-pane="0"] .sidebar-area';
const TEIL_2 = `Gross${PART_SEP}${PART_INFIX}00002.md`;
const TEIL_3 = `Gross${PART_SEP}${PART_INFIX}00003.md`;
const ALLE_TEILE = ['Gross.md', TEIL_2, TEIL_3].sort();

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufraeumen darf den Lauf nicht kippen */
  }
}

function vermerke(name, werte) {
  test
    .info()
    .annotations.push({ type: 'messung', description: `${name}: ${JSON.stringify(werte)}` });
}

function dateiZeile(section, beschriftung) {
  return section.locator('.area-file-row', { hasText: new RegExp(`^${beschriftung}$`) });
}

// Ein Bereich mit dem geteilten Dokument «Gross» (Haupt-Datei, zwei Folgeteile,
// Begleitdatei) und der Nachbar-Datei «Nachbar.md».
function baueBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-loeschen-teile-'));
  const teil = (rumpf, index) => {
    const geschrieben = writePartLine(rumpf, { index, base: 'Gross' });
    if (!geschrieben.ok) throw new Error(`Zuordnungs-Zeile: ${geschrieben.error}`);
    return geschrieben.text;
  };
  fs.writeFileSync(path.join(wurzel, 'Gross.md'), teil('# Kapitel 1\n\nAnfang\n', 1), 'utf8');
  fs.writeFileSync(path.join(wurzel, TEIL_2), teil('# Kapitel 2\n\nMitte\n', 2), 'utf8');
  fs.writeFileSync(path.join(wurzel, TEIL_3), teil('# Kapitel 3\n\nEnde\n', 3), 'utf8');
  fs.writeFileSync(path.join(wurzel, 'Gross.mdd'), '{}\n', 'utf8');
  fs.writeFileSync(path.join(wurzel, 'Nachbar.md'), '# Nachbar\n', 'utf8');
  return wurzel;
}

async function papierkorbNach(app, ordner) {
  fs.mkdirSync(ordner, { recursive: true });
  await hauptSenden(
    app,
    ({ shell }, ziel) => {
      const nfs = process.getBuiltinModule('node:fs');
      const npath = process.getBuiltinModule('node:path');
      shell.trashItem = async (p) => nfs.renameSync(p, npath.join(ziel, npath.basename(p)));
    },
    ordner,
  );
}

// Beantwortet allein die Lösch-Rückfrage mit «Löschen» (Antwort 0) und zählt sie.
async function stubLoeschRueckfrage(app) {
  await hauptSenden(app, ({ dialog }) => {
    globalThis.__trashCalls = 0;
    const echterDialog = dialog.showMessageBox;
    dialog.showMessageBox = async (win, opts) => {
      if (opts && opts.title === 'Datei löschen') {
        globalThis.__trashCalls += 1;
        return { response: 0 };
      }
      return echterDialog.call(dialog, win, opts);
    };
  });
}

async function bindeBereich(page, wurzel) {
  await expect
    .poll(async () => {
      const ergebnis = await page.evaluate((p) => window.api.openAreaPath(p), wurzel);
      return !!(ergebnis && ergebnis.ok !== false);
    })
    .toBe(true);
  await expect.poll(() => page.title()).toContain('(Bereich');
}

const gross = (ordner) =>
  fs
    .readdirSync(ordner)
    .filter((name) => name.startsWith('Gross'))
    .sort();

test.describe('GT-LOE-01: Geteiltes Dokument im Bereichs-Panel löschen (4T-003216)', () => {
  test('Haupt-Datei und Folgeteile gehen gemeinsam in den Papierkorb, die Begleitdatei bleibt', async () => {
    // Programmstart in der Prüfmaschine und das Warten auf den vollen Papierkorb
    // übersteigen zusammen die Vorgabe von 60 s (erster Lauf 2026-12-18).
    test.setTimeout(120000);
    const wurzel = baueBereich();
    const korb = `${wurzel}-korb`;
    const { app, page, userData } = await launchApp();
    try {
      await papierkorbNach(app, korb);
      await stubLoeschRueckfrage(app);
      await bindeBereich(page, wurzel);
      const section = page.locator(BEREICH);
      await expect(section).toBeVisible();
      // Die Folgeteile bleiben aus der Liste heraus: zwei Zeilen, «Gross» und «Nachbar».
      await expect(section.locator('.area-file-row')).toHaveCount(2);

      await dateiZeile(section, 'Gross').click({ button: 'right' });
      await page.locator('#context-menu [data-menu-id="area-file-delete"]').click();
      await expect.poll(() => hauptLesen(app, () => globalThis.__trashCalls || 0)).toBe(1);
      await expect(section.locator('.area-file-row')).toHaveCount(1);
      await expect.poll(() => fs.existsSync(path.join(wurzel, 'Gross.md'))).toBe(false);

      // Der Papierkorb füllt sich Datei für Datei; gewartet wird auf die volle
      // Liste, und ein roter Lauf nennt, was angekommen ist.
      await expect
        .soft(async () => expect(gross(korb)).toEqual(ALLE_TEILE))
        .toPass({ timeout: 10000 });
      const imKorb = gross(korb);
      const imOrdner = gross(wurzel);
      vermerke('papierkorb', imKorb);
      vermerke('ordner', imOrdner);
      expect.soft(imOrdner, 'im Ordner liegengeblieben').toEqual(['Gross.mdd']);
      expect(fs.existsSync(path.join(wurzel, 'Nachbar.md'))).toBe(true);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(korb);
    }
  });
});
