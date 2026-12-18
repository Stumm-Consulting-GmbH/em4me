// 4T-002769 (Epic 3E-000269, Story 4S-001241): Das Ausgeben der Datenbank als
// Paket in der realen Anordnung.
//
// **DB-PAK-01:** Handgriff «Datenbank als Paket ausgeben…» im Kopf der Übersicht
// der Datenbank, Dialog mit fest enthaltenen Dateien, Daten je Tabelle und
// weiteren Dokumenten, Speichern-Dialog des Haupt-Prozesses, geschriebene
// Paket-Datei, Bericht und eingetragener Stand im Steckbrief.
// **DB-PAK-02:** Abbrechen im Speichern-Dialog schreibt nichts, weder die
// Paket-Datei noch Kennung und Stand im Steckbrief, und führt zurück in die Wahl.
// **DB-PAK-03** (4T-002770, AK3, AK5): Ausgeben mit Änderungsbelegen und ersetzten
// Namen. Der Weg ist erst mit dem Haken «Daten mitgeben» wählbar, sein Hinweis
// steht da, der Bericht nennt Variante und Zahl der Platzhalter, im Paket steht
// die Beleg-Datei mit Platzhaltern, und die Datei des Erstellers bleibt Byte für
// Byte, wie sie war.
// **DB-PAK-04** (4T-002771, AK2, AK13): Einlesen in einen leeren Bereich über das
// Datei-Menü bis zum Bericht. Die Vorschau nennt jede Datei, die Datensätze je
// Tabelle und die Vorgabe-Rolle; geschrieben wird erst mit «Einlesen»; danach
// stehen Steckbrief samt Rollen und Tabelle samt Datensätzen im Bereich, und
// keine Marke des Einlesens bleibt liegen.
// **DB-PAK-05** (4T-002771): Abbrechen in der Vorschau schreibt nichts. Der Weg
// geht über den Handgriff «Paket einlesen…» im Kopf der Übersicht eines
// Bereichs ohne Datenbank.
// **DB-PAK-06** (4T-002772, E7): Nach dem Einlesen nennt die Übersicht im
// Steckbrief Paket, Fassung und Stand, die Feld-Liste kennzeichnet die
// gelieferten Felder als «geliefert», und die Vorschau des Umbenennens eines
// gelieferten Feldes nennt, dass eine spätere Aktualisierung des Pakets die
// Änderung melden wird. Ausgeführt wird das Umbenennen nicht.
// **DB-PAK-07** (4T-002775, O1 bis O3): Aktualisieren eines eingelesenen Pakets
// mit einem eigenen Feld. Der Ersteller gibt einen ersten Stand aus, der Empfänger
// liest ihn in einem zweiten Fenster ein und ergänzt ein eigenes Feld; der
// Ersteller ergänzt ein Feld und gibt einen zweiten Stand aus. «Paket einlesen…»
// beim Empfänger zeigt die Vorschau der Aktualisierung mit dem neuen Feld,
// geschrieben wird erst mit «Aktualisieren», und nach dem Bericht stehen das
// neue und das eigene Feld samt den Datensätzen in der Tabelle.
//
// **Warum es diese Fälle geben muss, obwohl die Unit-Fälle grün sind.** Die Kette
// reicht vom Knopf der Übersichts-Seite über die Brücke und die Kanäle
// `database:paketWahl` und `database:exportPaket`, die den gebundenen Bereich des
// Fensters und die Sicht des Index brauchen, bis in die Datei-Schicht. Bereich und
// Index gibt es erst in der laufenden Anwendung.
//
// **Der Speichern-Dialog wird im Haupt-Prozess ersetzt** (Muster
// `datenbank-austausch.spec.js`): Der Kanal holt `dialog.showSaveDialog` beim
// Aufruf, die Attrappe liefert den Zielpfad im Temp-Ordner oder den Abbruch.
//
// **Geprüft wird an Klassen, am Inhalt der geschriebenen Dateien und an vollen
// Sätzen der deutschen Oberfläche**: Die Vorgabe der Prüf-Umgebung ist Deutsch
// (`DEFAULT_TEST_SETTINGS` in `test/e2e/helpers/app.js`).
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');
const DE = require('../../../src/i18n/de.json');
const { lesePaketDatei, schreibePaketDatei } = require('../../../src/main/paket/paket-datei.js');
const { paketEndungen } = require('../../../src/shared/database/paket-positivliste.js');
const {
  ART_UPDATE,
  baueBeleg,
  anfuegeText,
} = require('../../../src/shared/database/change-record.js');

const P = 'database.paketExport.';

// Ein Satz der deutschen Oberfläche mit eingesetzten Werten.
function satz(key, werte = {}) {
  let text = DE[key];
  for (const [platz, wert] of Object.entries(werte))
    text = text.split(`{${platz}}`).join(String(wert));
  return text;
}

// Ein Zahl-Satz in Einzahl oder Mehrzahl.
function zahl(key, n) {
  return satz(`${key}.${n === 1 ? 'one' : 'other'}`, { n });
}

const PANE = '.pane-group[data-pane="0"]';
const UEBERSICHT = `${PANE} .pane-system .db-overview-page`;
const DIALOG = '.db-paket-export-modal';

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht kippen */
  }
}

const STECKBRIEF = [
  '---',
  'db-database:',
  '  name: Bibliothek',
  '  schemaVersion: "1.0"',
  '---',
  '',
  'Beschreibung.',
  '',
].join('\n');

const LIBRARY = [
  '---',
  'db-table:',
  '  lastId: 2',
  '  fields:',
  '    - name: Titel',
  '    - name: Preis',
  '      type: number',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Faust',
  '| 5',
  '|- id="r-00002"',
  '| Größe',
  '| 12.5',
  '```',
  '',
].join('\n');

function baueBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-aus-'));
  fs.writeFileSync(path.join(wurzel, 'Datenbank.md'), STECKBRIEF, 'utf8');
  fs.writeFileSync(path.join(wurzel, 'Library.md'), LIBRARY, 'utf8');
  fs.writeFileSync(path.join(wurzel, 'Notizen.md'), '# Notizen\n\nEin Dokument.\n', 'utf8');
  const ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-ziel-'));
  return { wurzel, ablage };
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

async function oeffneUebersicht(page) {
  await page.evaluate(() => {
    document.dispatchEvent(
      new CustomEvent('scg:open-system-page', { detail: { pageId: 'database-overview' } }),
    );
  });
  const uebersicht = page.locator(UEBERSICHT);
  await expect(uebersicht).toBeVisible({ timeout: 20000 });
  return uebersicht;
}

// Die Übersicht holt ihre Auskunft beim Öffnen einmal; läuft der Bereichs-Index
// dann noch an, steht der Handgriff noch nicht da (Muster DB-AUS-01).
async function warteAufHandgriff(uebersicht) {
  const knopf = uebersicht.locator('.db-overview-export-paket');
  await expect
    .poll(
      async () => {
        if ((await knopf.count()) > 0) return true;
        const neu = uebersicht.locator('.db-overview-refresh');
        if (await neu.isEnabled()) await neu.click();
        return false;
      },
      { timeout: 30000, intervals: [500] },
    )
    .toBe(true);
  return knopf;
}

// Ersetzt den Speichern-Dialog im Haupt-Prozess und zählt seine Aufrufe.
async function ersetzeSpeichernDialog(app, ergebnis) {
  await hauptSenden(
    app,
    ({ dialog }, payload) => {
      globalThis.__paketDialogAufrufe = 0;
      dialog.showSaveDialog = async () => {
        globalThis.__paketDialogAufrufe += 1;
        return payload;
      };
    },
    ergebnis,
  );
}

test.describe('DB-PAK: Datenbank als Paket ausgeben (4T-002769)', () => {
  test('DB-PAK-01: Handgriff in der Übersicht bis zur geschriebenen Paket-Datei', async () => {
    const { wurzel, ablage } = baueBereich();
    const ziel = path.join(ablage, 'Bibliothek-1.em4db');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufHandgriff(uebersicht);
      // Einmal je Datenbank, nicht je Tabelle.
      await expect(knopf).toHaveCount(1);
      await expect(knopf).toHaveText(DE[`${P}action`]);

      await ersetzeSpeichernDialog(app, { canceled: false, filePath: ziel });
      await knopf.click();
      const dialog = page.locator(DIALOG);
      await expect(dialog).toHaveCount(1);
      await expect(dialog.locator('.db-paket-export-version')).toHaveText(
        satz(`${P}versionLabel`, { version: '1.0' }),
      );
      await expect(dialog.locator('.db-paket-export-revision')).toHaveText(
        satz(`${P}revisionLabel`, { stand: 1 }),
      );
      // Jeder Haken steht in der Vorgabe nicht gesetzt.
      const tabelle = dialog.locator('.db-paket-export-table[data-pfad="Library.md"]');
      const notizen = dialog.locator('.db-paket-export-other[data-pfad="Notizen.md"]');
      await expect(tabelle).not.toBeChecked();
      await expect(notizen).not.toBeChecked();
      await tabelle.check();
      await notizen.check();
      await dialog.locator('.db-paket-export-ok').click();

      await expect(dialog.locator('.db-paket-export-report')).toBeVisible({ timeout: 20000 });
      expect(await hauptLesen(app, () => globalThis.__paketDialogAufrufe)).toBe(1);
      const zeilen = dialog.locator('.db-paket-export-report li');
      await expect(zeilen.nth(0)).toHaveText(satz(`${P}report.file`, { pfad: ziel }));
      await expect(zeilen.nth(1)).toHaveText(satz(`${P}report.revision`, { stand: 1 }));
      await expect(zeilen.nth(2)).toHaveText(zahl(`${P}report.tablesWith`, 1));
      await expect(zeilen.nth(4)).toHaveText(zahl(`${P}report.records`, 2));
      await expect(zeilen.nth(5)).toHaveText(zahl(`${P}report.documents`, 1));

      // Die Paket-Datei ist ein ZIP-Archiv, der Steckbrief trägt Kennung und Stand.
      expect(fs.existsSync(ziel)).toBe(true);
      expect(fs.readFileSync(ziel).subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004');
      const steckbrief = fs.readFileSync(path.join(wurzel, 'Datenbank.md'), 'utf8');
      expect(steckbrief).toMatch(/\n\s+package:\n/);
      expect(steckbrief).toMatch(/\n\s+revision: 1\n/);
      // Ausgeben ändert die Tabelle nicht.
      expect(fs.readFileSync(path.join(wurzel, 'Library.md'), 'utf8')).toBe(LIBRARY);

      await dialog.locator('.db-paket-export-close').click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });

  test('DB-PAK-02: Abbrechen im Speichern-Dialog schreibt nichts und führt zurück in die Wahl', async () => {
    const { wurzel, ablage } = baueBereich();
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufHandgriff(uebersicht);

      await ersetzeSpeichernDialog(app, { canceled: true });
      await knopf.click();
      const dialog = page.locator(DIALOG);
      await expect(dialog).toHaveCount(1);
      const tabelle = dialog.locator('.db-paket-export-table[data-pfad="Library.md"]');
      await tabelle.check();
      await dialog.locator('.db-paket-export-ok').click();
      await expect
        .poll(() => hauptLesen(app, () => globalThis.__paketDialogAufrufe), { timeout: 20000 })
        .toBe(1);

      // Zurück in der Wahl, ohne Satz, der Haken steht noch.
      await expect(dialog.locator('.db-paket-export-ok')).toBeEnabled();
      await expect(dialog.locator('.db-paket-export-error')).toBeHidden();
      await expect(tabelle).toBeChecked();
      expect(fs.readdirSync(ablage)).toEqual([]);
      expect(fs.readFileSync(path.join(wurzel, 'Datenbank.md'), 'utf8')).toBe(STECKBRIEF);

      await dialog.locator('.db-paket-export-cancel').click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });

  test('DB-PAK-03: mit ersetzten Namen gehen Platzhalter ins Paket, die Datei des Erstellers bleibt', async () => {
    const { wurzel, ablage } = baueBereich();
    // Eine Beleg-Datei im Schreib-Format der Anwendung, mit zwei Personen.
    const belege = [
      ['Erika Muster', 'ERIKA-PC'],
      ['Max Beispiel', 'MAX-PC'],
    ]
      .map(([benutzer, rechner], i) =>
        anfuegeText(
          baueBeleg({
            art: ART_UPDATE,
            id: 'r-00001',
            zeitpunkt: '2026-11-22T09:00:00Z',
            vorgang: i + 1,
            felder: [{ name: 'Preis', alt: '4', neu: '5' }],
            herkunft: { benutzer, rechner },
          }),
        ),
      )
      .join('');
    const belegPfad = path.join(wurzel, 'Library.mddl');
    fs.writeFileSync(belegPfad, belege, 'utf8');
    const ziel = path.join(ablage, 'Bibliothek-1.em4db');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufHandgriff(uebersicht);
      await ersetzeSpeichernDialog(app, { canceled: false, filePath: ziel });
      await knopf.click();
      const dialog = page.locator(DIALOG);
      await expect(dialog).toHaveCount(1);

      // Ohne Haken ist der Weg gesperrt, «ohne» ist gewählt.
      const ohne = dialog.locator('.db-paket-export-change-record[value="none"]');
      const ersetzt = dialog.locator('.db-paket-export-change-record[value="anonymized"]');
      const hinweis = dialog.locator('.db-paket-export-change-records-hint');
      await expect(ohne).toBeChecked();
      await expect(ersetzt).toBeDisabled();
      await expect(hinweis).toHaveText(DE[`${P}changeRecordsNeedsData`]);

      await dialog.locator('.db-paket-export-table[data-pfad="Library.md"]').check();
      await expect(ersetzt).toBeEnabled();
      await ersetzt.check();
      await expect(hinweis).toHaveText(DE[`${P}changeRecordsAnonymizedHint`]);
      await dialog.locator('.db-paket-export-ok').click();

      await expect(dialog.locator('.db-paket-export-report')).toBeVisible({ timeout: 20000 });
      const zeilen = dialog.locator('.db-paket-export-report li');
      await expect(zeilen.nth(7)).toHaveText(
        satz(`${P}changeRecordsLine`, { wert: DE[`${P}changeRecordsAnonymized`] }),
      );
      await expect(zeilen.nth(8)).toHaveText(zahl(`${P}report.replacedPeople`, 2));
      await expect(zeilen.nth(9)).toHaveText(zahl(`${P}report.replacedHosts`, 2));

      // Im Paket: die Beleg-Datei mit Platzhaltern, kein Name.
      const gelesen = await lesePaketDatei(ziel, {
        erlaubteEndungen: [...paketEndungen({ belegeReisenMit: true })],
      });
      expect(gelesen.ok).toBe(true);
      expect(gelesen.inhalt.beschreibung.changeRecords).toBe('anonymized');
      const imPaket = gelesen.inhalt.lies('Library.mddl');
      expect(imPaket.ok).toBe(true);
      const text = Buffer.from(imPaket.daten).toString('utf8');
      expect(text).toContain('| user-1\n| host-1');
      expect(text).toContain('| user-2\n| host-2');
      for (const name of ['Erika Muster', 'ERIKA-PC', 'Max Beispiel', 'MAX-PC'])
        expect(text).not.toContain(name);
      // Die Datei des Erstellers bleibt, wie sie war.
      expect(fs.readFileSync(belegPfad, 'utf8')).toBe(belege);

      await dialog.locator('.db-paket-export-close').click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });
});

// --- 4T-002771: ein Paket einlesen ---------------------------------------------------

const E = 'database.paketImport.';
const EINLESEN = '.db-paket-import-modal';
const KENNUNG = '3f0c2a6e-5d1b-4c58-9a57-0d6f4b2c9e11';

// Der Steckbrief des Pakets: Rollen und Vorgabe-Rolle, Kennung und Stand, keine Zuordnung.
// Die Vorgabe-Rolle «assistant» darf an «Library» nur ändern, nicht definieren; ein
// Fall, der die Definition anfasst, gibt «librarian» vor (Recht «Definieren»).
const paketSteckbrief = (vorgabeRolle = 'assistant') =>
  [
    '---',
    'db-database:',
    '  name: Bibliothek',
    '  schemaVersion: "1.0"',
    '  roles:',
    '    librarian: all',
    '    assistant:',
    '      Library: [update]',
    `  defaultRole: ${vorgabeRolle}`,
    '  package:',
    `    id: ${KENNUNG}`,
    '    revision: 1',
    '---',
    '',
    'Beschreibung.',
    '',
  ].join('\n');

// Schreibt ein Paket mit Steckbrief und der Tabelle samt zwei Datensätzen in die
// Ablage, über denselben Schreibweg wie das Ausgeben; dazu einen leeren Bereich.
async function bauePaketUndLeerenBereich({ vorgabeRolle } = {}) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-ein-'));
  const ablage = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-quelle-'));
  const paketPfad = path.join(ablage, 'Bibliothek-1.em4db');
  const enc = (text) => new TextEncoder().encode(text);
  const geschrieben = await schreibePaketDatei(
    paketPfad,
    {
      angaben: {
        id: KENNUNG,
        revision: 1,
        name: 'Bibliothek',
        version: '1.0',
        created: '2026-11-22T09:00:00Z',
        program: { name: 'EM4me', version: '1.160.0' },
        data: { tables: ['Library'] },
        changeRecords: 'none',
      },
      dateien: [
        { pfad: 'Datenbank.md', daten: enc(paketSteckbrief(vorgabeRolle)) },
        { pfad: 'Library.md', daten: enc(LIBRARY) },
      ],
    },
    { erlaubteEndungen: [...paketEndungen({ belegeReisenMit: false })] },
  );
  expect(geschrieben.ok).toBe(true);
  return { wurzel, ablage, paketPfad };
}

// Alle Pfade unter einem Ordner, relativ und mit Schrägstrich.
function alleDateien(wurzel, relativ = '') {
  const out = [];
  for (const eintrag of fs.readdirSync(path.join(wurzel, relativ), { withFileTypes: true })) {
    const pfad = relativ ? `${relativ}/${eintrag.name}` : eintrag.name;
    if (eintrag.isDirectory()) out.push(...alleDateien(wurzel, pfad));
    else out.push(pfad);
  }
  return out;
}

// Die Dateien, die ein Anwender im Bereich sieht: ohne Verwaltungs-Ordner mit Punkt.
const sichtbareDateien = (wurzel) =>
  alleDateien(wurzel)
    .filter((p) => !p.split('/').some((teil) => teil.startsWith('.')))
    .sort();

// Eine Marke des Einlesens, wo immer der Sperr-Ordner liegt.
const markenIm = (wurzel) =>
  alleDateien(wurzel).filter((p) => path.posix.basename(p).startsWith('einlesen-'));

// Ersetzt den Öffnen-Dialog im Haupt-Prozess und zählt seine Aufrufe.
async function ersetzeOeffnenDialog(app, ergebnis) {
  await hauptSenden(
    app,
    ({ dialog }, payload) => {
      globalThis.__paketOeffnenAufrufe = 0;
      dialog.showOpenDialog = async () => {
        globalThis.__paketOeffnenAufrufe += 1;
        return payload;
      };
    },
    ergebnis,
  );
}

// Hält das Menü des ersten Fensters bei jedem Neubau fest (Muster armMenuCapture
// in `arbeitsbereiche.spec.js`: Die Anwendung setzt Menüs je Fenster).
async function halteMenueFest(app) {
  await hauptSenden(app, ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win || win.__paketMenueGehalten) return;
    win.__paketMenueGehalten = true;
    const orig = win.setMenu.bind(win);
    win.setMenu = (menu) => {
      globalThis.__paketMenue = menu;
      return orig(menu);
    };
  });
}

// Klickt den Eintrag «Paket einer Datenbank…» unter Datei → Weitere
// Datei-Funktionen → Importieren, sobald er im festgehaltenen Menü frei steht.
async function klickeMenueEinlesen(app) {
  const label = DE['menu.file.importDatabasePaket'];
  await expect
    .poll(
      () =>
        hauptLesen(
          app,
          (_e, gesucht) => {
            const suche = (items) => {
              for (const it of items || []) {
                if (it.label === gesucht) return it;
                const tiefer = it.submenu ? suche(it.submenu.items) : null;
                if (tiefer) return tiefer;
              }
              return null;
            };
            const eintrag = globalThis.__paketMenue ? suche(globalThis.__paketMenue.items) : null;
            return !!(eintrag && eintrag.enabled);
          },
          label,
        ),
      { timeout: 20000 },
    )
    .toBe(true);
  await hauptSenden(
    app,
    (_e, gesucht) => {
      const suche = (items) => {
        for (const it of items || []) {
          if (it.label === gesucht) return it;
          const tiefer = it.submenu ? suche(it.submenu.items) : null;
          if (tiefer) return tiefer;
        }
        return null;
      };
      suche(globalThis.__paketMenue.items).click();
    },
    label,
  );
}

// Der Handgriff «Paket einlesen…» steht im Kopf der Übersicht, sobald ihre Auskunft da ist.
async function warteAufEinleseHandgriff(uebersicht) {
  const knopf = uebersicht.locator('.db-overview-import-paket');
  await expect
    .poll(
      async () => {
        if ((await knopf.count()) > 0) return true;
        const neu = uebersicht.locator('.db-overview-refresh');
        if ((await neu.count()) > 0 && (await neu.isEnabled())) await neu.click();
        return false;
      },
      { timeout: 30000, intervals: [500] },
    )
    .toBe(true);
  return knopf;
}

test.describe('DB-PAK: ein Paket einlesen (4T-002771)', () => {
  test('DB-PAK-04: Einlesen in einen leeren Bereich über das Datei-Menü bis zum Bericht', async () => {
    const { wurzel, ablage, paketPfad } = await bauePaketUndLeerenBereich();
    const { app, page, userData } = await launchApp();
    try {
      await halteMenueFest(app);
      await bindeBereich(page, wurzel);
      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [paketPfad] });
      await klickeMenueEinlesen(app);

      const dialog = page.locator(EINLESEN);
      await expect(dialog).toHaveCount(1, { timeout: 20000 });
      expect(await hauptLesen(app, () => globalThis.__paketOeffnenAufrufe)).toBe(1);
      // AK2: die Vorschau nennt die Paket-Datei, jede Datei und die Datensätze je Tabelle.
      await expect(dialog.locator('.db-paket-import-file')).toHaveText(
        satz(`${E}fileLabel`, { datei: 'Bibliothek-1.em4db' }),
      );
      await expect(dialog.locator('.db-paket-import-file-list li')).toHaveText([
        satz(`${E}fileLine`, { pfad: 'Datenbank.md', art: DE[`${E}art.steckbrief`] }),
        satz(`${E}fileLine`, { pfad: 'Library.md', art: DE[`${E}art.tabelle`] }),
        // 4T-002772 (E5, E6): die Beleg-Datei mit den Anker-Belegen und die Merk-Datei.
        satz(`${E}fileLine`, { pfad: 'Library.mddl', art: DE[`${E}art.beleg`] }),
        satz(`${E}fileLine`, { pfad: 'Area_Package.mdda', art: DE[`${E}art.merkdatei`] }),
      ]);
      await expect(dialog.locator('.db-paket-import-table-list li')).toHaveText([
        satz(`${E}tableLine.other`, { tabelle: 'Library.md', n: 2 }),
      ]);
      // AK13: die Vorgabe-Rolle steht ausdrücklich da.
      await expect(dialog.locator('.db-paket-import-default-role')).toHaveText(
        satz(`${E}defaultRole`, { rolle: 'assistant' }),
      );
      // Vor «Einlesen» ist nichts geschrieben.
      expect(sichtbareDateien(wurzel)).toEqual([]);

      await dialog.locator('.db-paket-import-ok').click();
      await expect(dialog.locator('.db-paket-import-report')).toBeVisible({ timeout: 20000 });
      await expect(dialog.locator('#db-paket-import-title')).toHaveText(DE[`${E}reportTitle`]);
      await expect(dialog.locator('.db-paket-import-report-files')).toHaveText(
        satz(`${E}report.files.other`, { n: 4 }),
      );
      await expect(dialog.locator('.db-paket-import-report-roles')).toHaveText(
        DE[`${E}report.roles`],
      );

      // Im Bereich: Steckbrief samt Rollen und Kennung, Tabelle samt Datensätzen,
      // dazu die Zähler-Datei der Vorgangs-Kennungen, die das Schreiben der
      // Datensätze anlegt (src/main/database/vorgangs-kennung.js).
      expect(sichtbareDateien(wurzel)).toEqual([
        'Area_Database.mdda',
        'Area_Package.mdda',
        'Datenbank.md',
        'Library.md',
        'Library.mddl',
      ]);
      const steckbrief = fs.readFileSync(path.join(wurzel, 'Datenbank.md'), 'utf8');
      expect(steckbrief).toContain('defaultRole: assistant');
      expect(steckbrief).toContain('librarian');
      expect(steckbrief).toContain(KENNUNG);
      const tabelle = fs.readFileSync(path.join(wurzel, 'Library.md'), 'utf8');
      for (const teil of ['r-00001', 'Faust', 'r-00002', 'Größe']) expect(tabelle).toContain(teil);
      // Keine Marke des Einlesens bleibt liegen.
      expect(markenIm(wurzel)).toEqual([]);

      await dialog.locator('.db-paket-import-close').click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });

  test('DB-PAK-05: Abbrechen in der Vorschau schreibt nichts', async () => {
    const { wurzel, ablage, paketPfad } = await bauePaketUndLeerenBereich();
    fs.writeFileSync(path.join(wurzel, 'Notizen.md'), '# Notizen\n', 'utf8');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufEinleseHandgriff(uebersicht);
      await expect(knopf).toHaveText(DE[`${E}action`]);
      const vorher = sichtbareDateien(wurzel);

      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [paketPfad] });
      await knopf.click();
      const dialog = page.locator(EINLESEN);
      await expect(dialog.locator('.db-paket-import-preview')).toBeVisible({ timeout: 20000 });
      await dialog.locator('.db-paket-import-cancel').click();
      await expect(dialog).toHaveCount(0);

      expect(sichtbareDateien(wurzel)).toEqual(vorher);
      expect(markenIm(wurzel)).toEqual([]);
      expect(fs.readFileSync(path.join(wurzel, 'Notizen.md'), 'utf8')).toBe('# Notizen\n');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });
});

const H = 'database.paketHerkunft.';

// Der Wert der Zeile «Herkunft» im Steckbrief der Übersicht, oder null ohne Zeile.
async function herkunftsZeile(uebersicht) {
  const zeile = uebersicht.locator('.db-overview-row').filter({
    has: uebersicht.page().locator('.db-overview-row-label', { hasText: DE[`${H}label`] }),
  });
  if ((await zeile.count()) === 0) return null;
  return zeile.locator('.db-overview-row-value').textContent();
}

test.describe('DB-PAK: Herkunft aus dem Paket (4T-002772)', () => {
  test('DB-PAK-06: Übersicht, Feld-Liste und Vorschau nennen das eingelesene Paket', async () => {
    // Die Vorschau des Umbenennens verlangt das Recht «Definieren» an der Tabelle.
    const { wurzel, ablage, paketPfad } = await bauePaketUndLeerenBereich({
      vorgabeRolle: 'librarian',
    });
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      const knopf = await warteAufEinleseHandgriff(uebersicht);
      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [paketPfad] });
      await knopf.click();
      const dialog = page.locator(EINLESEN);
      await expect(dialog.locator('.db-paket-import-preview')).toBeVisible({ timeout: 20000 });
      await dialog.locator('.db-paket-import-ok').click();
      await expect(dialog.locator('.db-paket-import-report')).toBeVisible({ timeout: 20000 });
      await dialog.locator('.db-paket-import-close').click();
      await expect(dialog).toHaveCount(0);

      // Steckbrief: Paket, Fassung und Stand. Den Zeitpunkt nennt der Satz in der
      // Form des Systems; geprüft wird der Satz bis zum Zeitpunkt.
      const bisZumDatum = satz(`${H}overviewLine`, {
        name: 'Bibliothek',
        version: '1.0',
        revision: 1,
        datum: '',
      });
      await expect
        .poll(
          async () => {
            const wert = await herkunftsZeile(uebersicht);
            if (wert !== null) return wert.startsWith(bisZumDatum);
            const neu = uebersicht.locator('.db-overview-refresh');
            if ((await neu.count()) > 0 && (await neu.isEnabled())) await neu.click();
            return false;
          },
          { timeout: 30000, intervals: [500] },
        )
        .toBe(true);
      expect(fs.readFileSync(path.join(wurzel, 'Area_Package.mdda'), 'utf8')).toContain(KENNUNG);

      // Feld-Liste: beide Felder stammen aus dem Paket und tragen die Kennzeichnung.
      const zeile = uebersicht.locator('tr').filter({
        has: page.locator('.db-overview-table-name', { hasText: 'Library' }),
      });
      await zeile.locator('.db-overview-fields').click();
      const abschnitt = uebersicht.locator('.db-fields');
      await expect(abschnitt.locator('.db-fields-table')).toBeVisible({ timeout: 15000 });
      const marken = abschnitt.locator('.db-fields-row .db-fields-origin');
      await expect(marken).toHaveText([DE[`${H}badge`], DE[`${H}badge`]]);
      await expect(marken.first()).toHaveAttribute('title', DE[`${H}badgeTitle`]);

      // Vorschau des Umbenennens: der Satz zur späteren Meldung; nicht ausgeführt.
      const titel = abschnitt.locator('.db-fields-row').filter({
        has: page.locator('.db-fields-name', { hasText: /^Titel/ }),
      });
      await titel.locator('.db-fields-rename').click();
      await abschnitt.locator('.db-fields-rename-name').fill('Werktitel');
      await abschnitt.locator('.db-fields-rename-preview').click();
      await expect(abschnitt.locator('.db-fields-preview')).toBeVisible({ timeout: 15000 });
      await expect(abschnitt.locator('.db-fields-preview-origin')).toHaveText(
        DE[`${H}previewNote`],
      );
      await abschnitt.locator('.db-fields-cancel').click();
      expect(fs.readFileSync(path.join(wurzel, 'Library.md'), 'utf8')).toContain('- name: Titel');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
      removeDir(ablage);
    }
  });
});

// --- 4T-002775: ein eingelesenes Paket aktualisieren -------------------------------

const U = 'database.paketUpdate.';

// Öffnet einen zweiten Bereich aus dem gebundenen Fenster heraus; die Anwendung
// öffnet ihn in einem neuen Fenster (Muster BE-09 in `bereiche.spec.js`).
async function oeffneZweitenBereich(app, page, wurzel) {
  const fenster = app.waitForEvent('window');
  await page.evaluate((p) => window.api.openAreaPath(p), wurzel);
  const zweite = await fenster;
  await zweite.waitForLoadState('domcontentloaded');
  await expect.poll(() => zweite.title(), { timeout: 20000 }).toContain('(Bereich');
  return zweite;
}

// Fügt über den Abschnitt «Felder» der Übersicht ein Feld am Ende der Tabelle
// «Library» hinzu und wartet auf die Bestätigung (Muster DB-SCH-02).
async function fuegeFeldHinzu(page, uebersicht, name) {
  const zeile = uebersicht.locator('tr').filter({
    has: page.locator('.db-overview-table-name', { hasText: 'Library' }),
  });
  await zeile.locator('.db-overview-fields').click();
  const abschnitt = uebersicht.locator('.db-fields');
  await expect(abschnitt.locator('.db-fields-table')).toBeVisible({ timeout: 15000 });
  await abschnitt.locator('.db-fields-add-open').click();
  await abschnitt.locator('.db-fields-add-name').fill(name);
  await abschnitt.locator('.db-fields-add-preview').click();
  await expect(abschnitt.locator('.db-fields-preview')).toBeVisible({ timeout: 15000 });
  await abschnitt.locator('.db-fields-confirm').click();
  await expect(abschnitt.locator('.db-fields-message:not(.db-fields-error)')).toBeVisible({
    timeout: 15000,
  });
}

// Gibt die Datenbank des Bereichs als Paket an `ziel` aus, wahlweise mit den
// Datensätzen der Tabelle, und schließt den Bericht.
async function gibPaketAus(app, page, uebersicht, ziel, { stand, mitDaten }) {
  const knopf = await warteAufHandgriff(uebersicht);
  await ersetzeSpeichernDialog(app, { canceled: false, filePath: ziel });
  await knopf.click();
  const dialog = page.locator(DIALOG);
  await expect(dialog).toHaveCount(1);
  await expect(dialog.locator('.db-paket-export-revision')).toHaveText(
    satz(`${P}revisionLabel`, { stand }),
  );
  if (mitDaten) await dialog.locator('.db-paket-export-table[data-pfad="Library.md"]').check();
  await dialog.locator('.db-paket-export-ok').click();
  await expect(dialog.locator('.db-paket-export-report')).toBeVisible({ timeout: 20000 });
  await dialog.locator('.db-paket-export-close').click();
  await expect(dialog).toHaveCount(0);
  expect(fs.existsSync(ziel)).toBe(true);
}

test.describe('DB-PAK: ein eingelesenes Paket aktualisieren (4T-002775)', () => {
  test('DB-PAK-07: Aktualisieren mit einem eigenen Feld bis zum Bericht', async () => {
    // Bereich des Erstellers mit Datenbank, leerer Bereich des Empfängers.
    const { wurzel: ersteller, ablage } = baueBereich();
    const empfaenger = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-paket-empf-'));
    const stand1 = path.join(ablage, 'Bibliothek-1.em4db');
    const stand2 = path.join(ablage, 'Bibliothek-2.em4db');
    const { app, page, userData } = await launchApp();
    try {
      // Erster Stand beim Ersteller, mit den Datensätzen der Tabelle.
      await bindeBereich(page, ersteller);
      const uebersichtA = await oeffneUebersicht(page);
      await gibPaketAus(app, page, uebersichtA, stand1, { stand: 1, mitDaten: true });

      // Einlesen beim Empfänger, danach ein eigenes Feld «Notiz».
      const seiteB = await oeffneZweitenBereich(app, page, empfaenger);
      const uebersichtB = await oeffneUebersicht(seiteB);
      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [stand1] });
      await (await warteAufEinleseHandgriff(uebersichtB)).click();
      const dialogB = seiteB.locator(EINLESEN);
      await expect(dialogB.locator('.db-paket-import-preview')).toBeVisible({ timeout: 20000 });
      await dialogB.locator('.db-paket-import-ok').click();
      await expect(dialogB.locator('.db-paket-import-report')).toBeVisible({ timeout: 20000 });
      await dialogB.locator('.db-paket-import-close').click();
      await expect(dialogB).toHaveCount(0);
      await fuegeFeldHinzu(seiteB, uebersichtB, 'Notiz');
      expect(fs.readFileSync(path.join(empfaenger, 'Library.md'), 'utf8')).toContain(
        '- name: Notiz',
      );

      // Zweiter Stand beim Ersteller mit dem neuen Feld «Jahr», ohne Datensätze.
      await fuegeFeldHinzu(page, uebersichtA, 'Jahr');
      await gibPaketAus(app, page, uebersichtA, stand2, { stand: 2, mitDaten: false });

      // «Paket einlesen…» beim Empfänger erkennt die Aktualisierung.
      await ersetzeOeffnenDialog(app, { canceled: false, filePaths: [stand2] });
      await (await warteAufEinleseHandgriff(uebersichtB)).click();
      const dialog = seiteB.locator(EINLESEN);
      const vorschau = dialog.locator('.db-paket-update-preview');
      await expect(vorschau).toBeVisible({ timeout: 20000 });
      await expect(dialog.locator('#db-paket-import-title')).toHaveText(DE[`${U}title`]);
      await expect(vorschau.locator('.db-paket-update-intro')).toHaveText(DE[`${U}intro`]);
      await expect(vorschau.locator('.db-paket-update-fields-list')).toContainText(
        satz(`${U}fields.added`, { tabelle: 'Library', feld: 'Jahr' }),
      );
      // Vor «Aktualisieren» ist nichts geschrieben.
      expect(fs.readFileSync(path.join(empfaenger, 'Library.md'), 'utf8')).not.toContain(
        '- name: Jahr',
      );
      const ok = dialog.locator('.db-paket-import-ok');
      await expect(ok).toHaveText(DE[`${U}ok`]);
      await ok.click();

      // Der Bericht steht, das neue Feld ist da und das eigene Feld noch.
      await expect(dialog.locator('.db-paket-update-report')).toBeVisible({ timeout: 20000 });
      await expect(dialog.locator('#db-paket-import-title')).toHaveText(DE[`${U}reportTitle`]);
      await expect(dialog.locator('.db-paket-update-report-intro')).toHaveText(
        DE[`${U}report.intro`],
      );
      const tabelle = fs.readFileSync(path.join(empfaenger, 'Library.md'), 'utf8');
      expect(tabelle).toContain('- name: Jahr');
      expect(tabelle).toContain('- name: Notiz');
      for (const teil of ['r-00001', 'Faust', 'r-00002', 'Größe']) expect(tabelle).toContain(teil);
      expect(markenIm(empfaenger)).toEqual([]);

      await dialog.locator('.db-paket-import-close').click();
      await expect(dialog).toHaveCount(0);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(ersteller);
      removeDir(empfaenger);
      removeDir(ablage);
    }
  });
});
