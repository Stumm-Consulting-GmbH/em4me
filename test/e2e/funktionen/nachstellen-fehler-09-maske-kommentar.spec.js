// Nachstellen Fehler Nr. 9 (Aufgabe 4T-003206): Masken der Datenbank zeigen
// private Kommentare in Feld-Werten, während die Datentabelle sie verbirgt.
//
// **Zweck.** 4T-003206 (Bündel 3E-000494): Seit der Behebung prüfen die Fälle a
// bis d das Soll; bis dahin stellten sie das gemeldete Fehlverhalten fest. Fall
// e ist die Gegenprobe an der Datentabelle (dort verborgen), Fall f prüft die
// Karteikarte, die nach der dokumentierten Regel ausgenommen ist (im Kopf-Block
// ist `%%` Text). Jeder Fall schreibt die beobachteten Werte als Zeile «BELEG
// Nr. 9, Fall …» in die Ausgabe, und zwar vor seinen Erwartungen, damit der
// Beleg auch bei einem roten Fall dasteht.
//
// **Soll nach der Entscheidung zur Aufgabe:** Im Datensatz-Block zeigt jedes
// Feld lesend den sichtbaren Text, also ohne Kommentar und ohne Marker. Wert und
// Befund entstehen aus dem sichtbaren Text: Eine Zahl mit Kommentar ist eine
// gültige Zahl ohne Kennzeichnung, bekommt bearbeitend aber wie im Gitter eine
// einfache Text-Eingabe mit dem Rohtext samt Kommentar, damit er beim Speichern
// erhalten bleibt. Ein Verweis wird am sichtbaren Text aufgelöst. Die
// Listen-Maske liest ihre Zeilen über dieselbe Lese-Stufe und zeigt sie ebenso
// ohne Kommentar.
//
// **Vorbilder.** Start, Bereich, Tabelle «Kunden», Öffnen der Tabelle und der
// Maske: test/e2e/funktionen/datenbank-maske.spec.js (`baueBereich` mit
// `verweis: true`, `bindeBereich`, `oeffneTabelle`, `oeffneMaskeFuer`, Warten
// auf die Ziele des Verweis-Feldes aus DB-MAS-05). Listen-Maske:
// test/e2e/funktionen/datenbank-liste.spec.js (Abfrage-Datei mit
// `editable: true`, Gitter `.db-list`, DB-LIS-01). Datentabelle:
// test/e2e/funktionen/prozent-kommentare.spec.js, PK-07. Karteikarte:
// test/e2e/funktionen/datenbank-kartei.spec.js, DB-KAR-04 (Bereich, Lesen über
// `databaseDatensatz`); geöffnet wird die Maske über dasselbe Ereignis
// `scg:open-form` mit dem Tabellen-Pfad wie in
// src/renderer/modules/database/karteikarte-ansichten.js.
//
// **Nicht nachgestellt:** die Wert-Platzhalter der gestalteten Maske
// (`{{value:…}}`). Sie rechnen einen Ausdruck und zeigen keinen Feld-Text; wie
// ein Ausdruck einen Text-Wert mit Kommentar ausgibt, ist im Bestand an keiner
// Prüfdatei belegt.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { hauptSenden } = require('../helpers/haupt-zugriff');

const PANE = '.pane-group[data-pane="0"]';
const MASKE = `${PANE} .pane-system .db-form-page`;
const BLOCK_LESE = `${SEL.markdownBody0} .perspective-records`;
const KENNUNG = 'r-00001';
const WARTE_MS = 20000;

// Die Kommentar-Texte, je einer Stelle zugeordnet.
const GEHEIM_NAME = 'GEHEIM-NAME';
const GEHEIM_ZAHL = 'GEHEIM-ZAHL';
const GEHEIM_VERWEIS = 'GEHEIM-VERWEIS';
const GEHEIM_KARTE = 'GEHEIM-KARTE';

function tmpDir(praefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), praefix));
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht kippen */
  }
}

// Der Bereich nach `baueBereich({ verweis: true })` aus datenbank-maske.spec.js,
// mit drei Abweichungen: «Anna Muster» und ihre Menge tragen je einen privaten
// Kommentar, die Bestellung verweist auf «r-00002» mit Kommentar in der Zelle,
// und dazu kommen eine Listen-Maske über «Kunden» und ein Vergleichs-Dokument
// mit einer Datentabelle, die dieselben beiden Werte trägt.
function baueBereich() {
  const wurzel = tmpDir('em4me-nachstellen-09-');
  const lege = (name, zeilen) => {
    const pfad = path.join(wurzel, name);
    fs.writeFileSync(pfad, zeilen.join('\n'), 'utf8');
    return pfad;
  };
  lege('Datenbank.md', ['---', 'db-database:', '  name: Mini-CRM', '---', '', 'Beschreibung.', '']);
  const tabelle = lege('Kunden.md', [
    '---',
    'db-table:',
    '  lastId: 2',
    '  fields:',
    '    - name: Name',
    '      type: string',
    '      required: true',
    '    - name: Menge',
    '      type: number',
    "      check: 'value > 0'",
    '    - name: Aktiv',
    '      type: boolean',
    '  key: Name',
    '  display: Name',
    '---',
    '',
    '```perspective-records',
    `|- id="${KENNUNG}"`,
    `| Anna Muster %%${GEHEIM_NAME}%%`,
    `| 12 %%${GEHEIM_ZAHL}%%`,
    '| x',
    '|- id="r-00002"',
    '| Beat Beispiel',
    '| 3',
    '|',
    '```',
    '',
  ]);
  const bestellungen = lege('Bestellungen.md', [
    '---',
    'db-table:',
    '  lastId: 1',
    '  fields:',
    '    - name: Titel',
    '      type: string',
    '    - name: Kunde',
    '      type: record',
    '      options:',
    '        table: Kunden',
    '---',
    '',
    '```perspective-records',
    `|- id="${KENNUNG}"`,
    '| Erste Bestellung',
    `| r-00002 %%${GEHEIM_VERWEIS}%%`,
    '```',
    '',
  ]);
  // Listen-Maske nach dem Muster `FRISTEN_LISTE` aus datenbank-liste.spec.js.
  const liste = lege('Kunden Liste.md', [
    '---',
    'db-query:',
    '  editable: true',
    '---',
    '',
    '# Kunden Liste',
    '',
    '```perspective-query',
    'TABLE RECORDS Name, Menge FROM "Kunden"',
    '```',
    '',
  ]);
  // Datentabelle nach der Vorlage prozent-kommentare-datentabelle.md (PK-07).
  const vergleich = lege('Vergleich.md', [
    '# Vergleich in der Datentabelle',
    '',
    'Sichtbarer Anfang.',
    '',
    '```perspective-datatable',
    'columns: Name:text, Menge:number(2)',
    `| Anna Muster %%${GEHEIM_NAME}%% | 12 %%${GEHEIM_ZAHL}%% |`,
    '| Beat Beispiel | 3 |',
    '```',
    '',
    'Sichtbares Ende.',
    '',
  ]);
  return { wurzel, tabelle, bestellungen, liste, vergleich };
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

async function oeffneTabelle(app, page, tabelle) {
  await hauptSenden(
    app,
    ({ BrowserWindow }, p) => {
      BrowserWindow.getAllWindows()[0].webContents.send('file:openExternal', [p]);
    },
    tabelle,
  );
  await expect(page.locator(SEL.tabs0).first()).toBeVisible();
}

// Öffnet die Maske über die Verdrahtungs-Schnittstelle der Seite (Muster
// `oeffneMaskeFuer` in datenbank-maske.spec.js).
async function oeffneMaskeFuer(page, tabelle, kennung) {
  await page.evaluate(
    ({ filePath, recordId }) => {
      document.dispatchEvent(new CustomEvent('scg:open-form', { detail: { filePath, recordId } }));
    },
    { filePath: tabelle, recordId: kennung },
  );
  const maske = page.locator(MASKE);
  await expect(maske.locator('.db-form-edit')).toHaveCount(1, { timeout: WARTE_MS });
  return maske;
}

function feldIn(maske, name) {
  return maske.locator(`.db-form-field[data-field="${name}"]`);
}

// Die Texte aller Zellen einer Datensatz-Zeile in der Lese-Ansicht des
// Tabellen-Dokuments, als Beobachtung des Datensatz-Blocks.
async function blockZeile(page, kennung) {
  const zeile = page.locator(`${BLOCK_LESE} tr.prc-row[data-rec-id="${kennung}"]`);
  return zeile.locator('td').evaluateAll((els) => els.map((e) => e.textContent));
}

// Bindet den Bereich, öffnet das Tabellen-Dokument bis zur gerenderten Tabelle
// und wartet, bis der Bereichs-Index «Kunden» kennt (Muster DB-MAS-05).
async function bereitMitTabelle(app, page, bereich) {
  await bindeBereich(page, bereich.wurzel);
  await oeffneTabelle(app, page, bereich.tabelle);
  await expect(page.locator(`${BLOCK_LESE} table.prc-table`)).toBeVisible({ timeout: WARTE_MS });
  await expect
    .poll(
      async () =>
        (await page.evaluate(() => window.api.databaseDatensaetze({ tabelle: 'Kunden' }))).status,
      { timeout: WARTE_MS },
    )
    .toBe('ready');
}

test.describe('Nachstellen Fehler Nr. 9: Masken verbergen private Kommentare in Feld-Werten', () => {
  test('Fall a: Einzel-Maske zeigt lesend den Kommentar im Text-Feld', async () => {
    const bereich = baueBereich();
    const { app, page, userData } = await launchApp();
    try {
      await bereitMitTabelle(app, page, bereich);
      const imBlock = await blockZeile(page, KENNUNG);

      const maske = await oeffneMaskeFuer(page, bereich.tabelle, KENNUNG);
      const wert = feldIn(maske, 'Name').locator('.db-form-value');
      await expect(wert).toHaveCount(1);
      const gezeigt = await wert.textContent();
      console.log(
        'BELEG Nr. 9, Fall a:',
        JSON.stringify({
          ansicht: 'Einzel-Maske lesend, Feld Name',
          maske: gezeigt,
          datensatzBlockLeseAnsicht: imBlock,
        }),
      );

      // Soll: der sichtbare Text ohne Kommentar und ohne Marker.
      expect(gezeigt).not.toContain(GEHEIM_NAME);
      expect(gezeigt).not.toContain('%%');
      expect(gezeigt).toBe('Anna Muster');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(bereich.wurzel);
    }
  });

  test('Fall b: Einzel-Maske liest eine Zahl mit Kommentar als gültige Zahl', async () => {
    const bereich = baueBereich();
    const { app, page, userData } = await launchApp();
    try {
      await bereitMitTabelle(app, page, bereich);
      const maske = await oeffneMaskeFuer(page, bereich.tabelle, KENNUNG);
      const feld = feldIn(maske, 'Menge');
      await expect(feld).toHaveCount(1);
      const lesend = {
        wert: await feld.locator('.db-form-value').textContent(),
        klassen: await feld.getAttribute('class'),
        befund: await feld.getAttribute('data-form-err'),
        meldung: await feld.locator('.db-form-message').textContent(),
      };

      // Bearbeitend: Welche Eingabe-Art bekommt das Feld, und was steht darin?
      await maske.locator('.db-form-edit').click();
      const eingabe = feld.locator('.db-form-input');
      await expect(eingabe).toHaveCount(1, { timeout: WARTE_MS });
      const bearbeitend = {
        art: await eingabe.evaluate((e) => e.type),
        wert: await eingabe.inputValue(),
      };
      await maske.locator('.db-form-discard').click();
      await expect(maske.locator('input, textarea')).toHaveCount(0, { timeout: WARTE_MS });

      console.log(
        'BELEG Nr. 9, Fall b:',
        JSON.stringify({ ansicht: 'Einzel-Maske, Feld Menge', lesend, bearbeitend }),
      );

      // Soll: lesend die Zahl ohne Kommentar und ohne Kennzeichnung; bearbeitend
      // eine Text-Eingabe mit dem Rohtext, damit der Kommentar erhalten bleibt.
      expect(lesend.wert).toBe('12');
      expect(lesend.klassen).not.toMatch(/db-form-marked/);
      expect(lesend.befund).toBeNull();
      expect(bearbeitend.art).toBe('text');
      expect(bearbeitend.wert).toBe(`12 %%${GEHEIM_ZAHL}%%`);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(bereich.wurzel);
    }
  });

  test('Fall c: Verweis-Anzeige der Einzel-Maske zeigt den Wert ohne Kommentar', async () => {
    const bereich = baueBereich();
    const { app, page, userData } = await launchApp();
    try {
      await bereitMitTabelle(app, page, bereich);
      const maske = await oeffneMaskeFuer(page, bereich.bestellungen, KENNUNG);
      const kunde = feldIn(maske, 'Kunde');
      const wert = kunde.locator('.db-form-value');
      await expect(wert).toHaveCount(1);
      const gezeigt = await wert.textContent();
      const unaufgeloest = await kunde.locator('.db-form-unresolved').count();
      console.log(
        'BELEG Nr. 9, Fall c:',
        JSON.stringify({
          ansicht: 'Einzel-Maske lesend, Verweis-Feld Kunde',
          maske: gezeigt,
          alsUnaufgeloestMarkiert: unaufgeloest === 1,
        }),
      );

      // Soll: Der Verweis zeigt seinen sichtbaren Text oder, sobald die Ziele
      // geladen sind, die aufgelöste Anzeige-Form «Beat Beispiel (r-00002)»; in
      // keinem Fall den Kommentar.
      expect(gezeigt).not.toContain(GEHEIM_VERWEIS);
      expect(gezeigt).toContain('r-00002');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(bereich.wurzel);
    }
  });

  test('Fall d: Listen-Maske zeigt die Zeile ohne Kommentar', async () => {
    const bereich = baueBereich();
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, bereich.wurzel);
      await oeffneTabelle(app, page, bereich.liste);
      const gitter = page.locator(`${SEL.markdownBody0} .db-list`);
      await expect(gitter.locator('table.db-list-table')).toBeVisible({ timeout: WARTE_MS });
      // Beide Datensätze stehen da, bevor gelesen wird.
      await expect(gitter.locator('tbody tr.db-list-row')).toHaveCount(2, { timeout: WARTE_MS });
      // Kopf: Datensatz, Name, Menge, Aktionen (Aufbau wie DB-LIS-01).
      const koepfe = await gitter
        .locator('thead th')
        .evaluateAll((els) => els.map((e) => e.textContent));
      const zeilen = await gitter
        .locator('tbody tr.db-list-row')
        .evaluateAll((els) =>
          els.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)),
        );
      // UNSICHER: Die Zeile «Anna Muster» wird am Text gesucht; ob die Spalte
      // «Datensatz» die Anzeige-Form mit oder ohne Kommentar zeigt, ist nicht
      // belegt. Der Fall prüft deshalb das ganze Gitter und belegt jede Zeile.
      console.log(
        'BELEG Nr. 9, Fall d:',
        JSON.stringify({ ansicht: 'Listen-Maske lesend', koepfe, zeilen }),
      );

      // Soll: Im Gitter der Listen-Maske steht kein Kommentar.
      await expect(gitter.locator('tbody')).not.toContainText(GEHEIM_NAME);
      await expect(gitter.locator('tbody')).not.toContainText(GEHEIM_ZAHL);
      await expect(gitter.locator('tbody')).toContainText('Anna Muster');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(bereich.wurzel);
    }
  });

  test('Fall e (Gegenprobe): Datentabelle verbirgt dieselben Kommentare', async () => {
    const bereich = baueBereich();
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, bereich.wurzel);
      await oeffneTabelle(app, page, bereich.vergleich);
      const body = page.locator(SEL.markdownBody0);
      await expect(body).toContainText('Sichtbares Ende');
      const grid = body.locator('.perspective-datatable[data-dt-index="0"]');
      await expect(grid.locator('.pdt-grid')).toBeVisible();
      const ersteZeile = grid.locator('tr[data-dt-row="0"]');
      const name = await ersteZeile.locator('td[data-dt-col="0"]').textContent();
      const zahl = ersteZeile.locator('td[data-dt-col="1"]');
      const zahlText = await zahl.textContent();
      const zahlKlassen = await zahl.getAttribute('class');
      console.log(
        'BELEG Nr. 9, Fall e:',
        JSON.stringify({
          ansicht: 'Datentabelle lesend (Vergleich)',
          name,
          menge: zahlText,
          mengeKlassen: zahlKlassen,
        }),
      );

      // Erwartung der Gegenprobe: In der Datentabelle ist der Kommentar
      // verborgen, die Zahl bleibt eine Zahl (Muster PK-07).
      await expect(grid).not.toContainText('GEHEIM');
      await expect(zahl).not.toHaveClass(/pdt-cell-error/);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(bereich.wurzel);
    }
  });
});

// --- Fall f: Karteikarte, ausgenommen ----------------------------------------------
//
// Die Aufgabe nimmt Karteikarten ausdrücklich aus: Ihre Felder stehen im
// Kopf-Block, und dort ist `%%` nach der dokumentierten Regel Text und kein
// privater Kommentar. 4T-003206 (Bündel 3E-000494): Der Fall prüft, dass die
// Maske den Wert dort unverändert samt `%%` zeigt.

// Der Bereich nach `baueBereichZumAnlegen` aus datenbank-kartei.spec.js; der
// Ort der Karteikarte trägt die Zeichenfolge mit `%%`.
function baueKarteiBereich() {
  const wurzel = tmpDir('em4me-nachstellen-09-kartei-');
  const lege = (rel, text) => {
    const pfad = path.join(wurzel, rel);
    fs.writeFileSync(pfad, text, 'utf8');
    return pfad;
  };
  lege(
    'Datenbank.md',
    ['---', 'db-database:', '  name: Verlag', '---', '', 'Beschreibung.', ''].join('\n'),
  );
  fs.mkdirSync(path.join(wurzel, 'Autoren'));
  const autoren = lege(
    path.join('Autoren', 'Autoren.md'),
    [
      '---',
      'db-table:',
      '  storage: cards',
      '  fields:',
      '    - name: Name',
      '    - name: Ort',
      '  key: Name',
      '  lastId: 1',
      '---',
      '',
      'Je Autor eine Karteikarte in diesem Ordner.',
      '',
    ].join('\n'),
  );
  lege(
    path.join('Autoren', 'Ada.md'),
    [
      '---',
      'db-record: r-00001',
      'Name: Ada Lovelace',
      `Ort: London %%${GEHEIM_KARTE}%%`,
      '---',
      '',
      'Freier Text über Ada.',
      '',
    ].join('\n'),
  );
  return { wurzel, autoren };
}

test.describe('Nachstellen Fehler Nr. 9: Karteikarte (ausgenommen)', () => {
  test('Fall f: Einzel-Maske einer Karteikarte zeigt den Feld-Wert aus dem Kopf-Block', async () => {
    const { wurzel, autoren } = baueKarteiBereich();
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      // Lesen über den Kanal der Maske, bis der Index die Karteikarte kennt
      // (Aufruf wie in DB-KAR-04).
      let gelesen = null;
      await expect
        .poll(
          async () => {
            gelesen = await page.evaluate(
              (t) =>
                window.api.databaseDatensatz({ tabelle: t, kennung: 'r-00001', sprache: 'en' }),
              autoren,
            );
            return gelesen && gelesen.status;
          },
          { timeout: WARTE_MS },
        )
        .toBe('ready');

      // UNSICHER: Das Öffnen der Maske einer Kartei-Tabelle über `scg:open-form`
      // mit dem Pfad der Tabellen-Datei ist im Quelltext belegt
      // (karteikarte-ansichten.js, `oeffneMaskeUeberEreignis`), in den
      // Ablauf-Prüfdateien aber nur über die Kommando-Palette oder die
      // Listen-Maske (datenbank-kartei-schreibwege.spec.js, DB-KAS-04/05).
      const maske = await oeffneMaskeFuer(page, autoren, 'r-00001');
      const wert = feldIn(maske, 'Ort').locator('.db-form-value');
      await expect(wert).toHaveCount(1);
      const gezeigt = await wert.textContent();
      console.log(
        'BELEG Nr. 9, Fall f:',
        JSON.stringify({
          ansicht: 'Einzel-Maske einer Karteikarte lesend, Feld Ort (ausgenommen)',
          maske: gezeigt,
          kanalErwartet: gelesen ? gelesen.erwartet : null,
        }),
      );

      // Soll: In der Karteikarte ist `%%` Text und bleibt sichtbar.
      expect(gelesen.karteikarte).toBe(true);
      expect(gezeigt).toBe(`London %%${GEHEIM_KARTE}%%`);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});
