// 4T-002539 (Epic 3E-000267, F2 A, F9 A, O6; AK3, AK4): DB-SCH-09 — die im Text
// geänderte Definition einer Tabelle beim Speichern im Editor, in der realen
// Anordnung: Zurückhalten im automatischen Speichern mit Hinweis in der
// Statusleiste, Rückfrage beim Speichern von Hand, «Abbrechen» und «Nur den Text
// speichern» in der Tabellen-Form, Rückfrage beim Umbenennen in der Kartei-Form.
//
// **Warum es diesen Fall geben muss, obwohl die Unit-Fälle grün sind.** Die
// Rückfrage entsteht im Haupt-Prozess mit der Verdrahtung, das Zurückhalten
// verlangt das Zusammenspiel von automatischem Speichern, Reiter und
// Statusleiste im Anzeige-Prozess. Nur hier zeigt sich, dass ein Speichern im
// Editor die Rückfrage tatsächlich auslöst und ihre Antwort richtig ankommt.
//
// **Eigene Datei** statt `datenbank-schema.spec.js`: Jene steht mit DB-SCH-01 bis
// DB-SCH-08 an ihrem Zeilen-Budget für Prüfdateien. Das Meldungs-Fenster des
// Haupt-Prozesses wird zur Laufzeit ersetzt (Muster `datenbank-berechtigung.spec.js`).
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, oeffneDokumentImFenster } = require('../helpers/app');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');
const { SEL } = require('../helpers/selectors');

const DE = require('../../../src/i18n/de.json');
const PANE = '.pane-group[data-pane="0"]';
const UEBERSICHT = `${PANE} .pane-system .db-overview-page`;

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht kippen */
  }
}

// Ein Datenbank-Bereich ohne Rollen mit «Library» in Tabellen-Form (ein
// Datensatz) und «Authors» in Kartei-Form (eine Karteikarte).
function baueBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-db-schema-text-'));
  const schreibe = (rel, zeilen) => {
    const datei = path.join(wurzel, rel);
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    fs.writeFileSync(datei, zeilen.join('\n'), 'utf8');
    return datei;
  };
  schreibe('Datenbank.md', ['---', 'db-database:', '  name: Bibliothek', '---', '']);
  const library = schreibe('Library.md', [
    '---',
    'db-table:',
    '  lastId: 1',
    '  fields:',
    '    - name: title',
    '      label: Title',
    '    - name: pages',
    '      label: Pages',
    '---',
    '',
    '```perspective-records',
    '|- id="r-00001"',
    '| Solaris',
    '| 224',
    '```',
    '',
  ]);
  const authors = schreibe(path.join('Authors', 'Authors.md'), [
    '---',
    'db-table:',
    '  storage: cards',
    '  fields:',
    '    - name: name',
    '    - name: born',
    '      type: number',
    '---',
    '',
    'Je Autor eine Karteikarte.',
    '',
  ]);
  schreibe(path.join('Authors', 'Lem.md'), [
    '---',
    'db-record: r-00001',
    'name: Lem',
    'born: 1921',
    '---',
    '',
  ]);
  return { wurzel, library, authors };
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

// Die Übersicht zeigt beide Tabellen, sobald der Index bereit ist; erst dann
// lässt der Schutz der Definition ein Speichern der Definition zu.
async function warteAufIndex(page) {
  await page.evaluate(() => {
    document.dispatchEvent(
      new CustomEvent('scg:open-system-page', { detail: { pageId: 'database-overview' } }),
    );
  });
  const uebersicht = page.locator(UEBERSICHT);
  await expect(uebersicht).toBeVisible({ timeout: 20000 });
  const namen = uebersicht.locator('.db-overview-table-name');
  await expect
    .poll(
      async () => {
        if ((await namen.count()) === 2) return true;
        const neu = uebersicht.locator('.db-overview-refresh');
        if (await neu.isEnabled()) await neu.click();
        return false;
      },
      { timeout: 30000, intervals: [500] },
    )
    .toBe(true);
}

async function bearbeite(app, page, datei, text) {
  await oeffneDokumentImFenster(app, page, datei);
  await page.locator(SEL.viewBtn('source')).click();
  const stift = page.locator(SEL.btnEdit);
  await expect(stift).toBeVisible();
  if (!(await stift.evaluate((knopf) => knopf.classList.contains('active')))) await stift.click();
  await expect(stift).toHaveClass(/\bactive\b/);
  await expect(page.locator(SEL.editorContent0)).toContainText(text);
}

// Am Ende der Zeile mit `zeilenText` Text einfügen, ohne Einrückungs-Automatik.
async function fuegeEin(page, zeilenText, text) {
  await page.locator(`${SEL.editorContent0} .cm-line`, { hasText: zeilenText }).first().click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(text);
}

// Das Meldungs-Fenster des Haupt-Prozesses: schreibt mit und antwortet mit dem
// Knopf, den `antworte` zuletzt gesetzt hat.
async function ersetzeMeldungsFenster(app) {
  await hauptSenden(app, ({ dialog }) => {
    globalThis.__textWegFragen = [];
    globalThis.__textWegKnopf = 1;
    dialog.showMessageBox = async (_win, optionen) => {
      const o = optionen || _win || {};
      globalThis.__textWegFragen.push({
        type: o.type,
        message: o.message || '',
        detail: o.detail || '',
        buttons: o.buttons || [],
      });
      return { response: globalThis.__textWegKnopf };
    };
  });
}

function antworte(app, knopf) {
  return hauptSenden(
    app,
    (_e, k) => {
      globalThis.__textWegKnopf = k;
    },
    knopf,
  );
}

function fragen(app) {
  return hauptLesen(app, () => globalThis.__textWegFragen || []);
}

// N4: Art und Feld der Liste «Änderungen der Definition» einer Tabelle, jüngster
// Beleg zuerst (Muster `datenbank-schema.spec.js`).
async function belegZeilen(page, name) {
  await page.evaluate(() => {
    document.dispatchEvent(
      new CustomEvent('scg:open-system-page', { detail: { pageId: 'database-overview' } }),
    );
  });
  const uebersicht = page.locator(UEBERSICHT);
  const zeile = uebersicht
    .locator('tr')
    .filter({ has: page.locator('.db-overview-table-name', { hasText: name }) });
  await zeile.locator('.db-overview-definition-log').click();
  const abschnitt = uebersicht.locator('.db-definition-log');
  await expect(abschnitt.locator('.db-definition-log-subject')).toContainText(`«${name}»`);
  await expect(abschnitt.locator('.db-definition-log-table')).toBeVisible({ timeout: 15000 });
  return abschnitt
    .locator('.db-definition-log-row')
    .evaluateAll((zeilen) => zeilen.map((z) => [...z.children].slice(2).map((c) => c.textContent)));
}

test.describe('DB-SCH-09: geänderte Definition beim Speichern im Editor (4T-002539)', () => {
  test('Zurückhalten im Hintergrund, Rückfrage mit «Abbrechen» und «Nur den Text speichern», Umbenennen in der Kartei-Form', async () => {
    const { wurzel, library, authors } = baueBereich();
    const libraryVorher = fs.readFileSync(library, 'utf8');
    const authorsVorher = fs.readFileSync(authors, 'utf8');
    const { page, app, userData } = await launchApp({
      settings: { language: 'de', autoSave: true },
    });
    try {
      await bindeBereich(page, wurzel);
      await warteAufIndex(page);
      await ersetzeMeldungsFenster(app);
      const hinweis = page.locator('#statusbar-hint');

      // O6: Ein Feld am Anfang der Tabellen-Form verschiebt alle Zellen. Das
      // automatische Speichern hält die Datei zurück und sagt es.
      await bearbeite(app, page, library, 'label: Pages');
      await fuegeEin(page, 'fields:', '\n    - name: isbn');
      await expect(hinweis).toContainText(DE['database.textChange.pendingHint'], {
        timeout: 15000,
      });
      expect(fs.readFileSync(library, 'utf8')).toBe(libraryVorher);
      expect(await fragen(app)).toEqual([]);
      await expect(page.locator(SEL.dirtyTab0).first()).toBeVisible();

      // AK3: Speichern von Hand fragt; «Abbrechen» speichert nichts, ohne Fehler.
      // Teil B: Das Feld am Anfang ist ausführbar; «Abbrechen» steht an dritter Stelle.
      await antworte(app, 2);
      await page.keyboard.press('Control+s');
      await expect.poll(async () => (await fragen(app)).length, { timeout: 15000 }).toBe(1);
      const [erste] = await fragen(app);
      expect(erste.buttons).toEqual([
        DE['database.textChange.weg.ausfuehren'],
        DE['database.textChange.weg.nurText'],
        DE['database.textChange.weg.abbrechen'],
      ]);
      expect(erste.message).toContain('«Library»');
      expect(erste.detail).toContain('Feld «isbn» hinzugefügt');
      expect(fs.readFileSync(library, 'utf8')).toBe(libraryVorher);
      await expect(page.locator(SEL.dirtyTab0).first()).toBeVisible();

      // «Nur den Text speichern»: geschrieben, Hinweis in der Statusleiste.
      await antworte(app, 1);
      await page.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(library, 'utf8'), { timeout: 15000 })
        .toContain('    - name: isbn\n    - name: title');
      await expect(hinweis).toContainText(DE['database.textChange.textOnlyHint']);
      expect(fs.readFileSync(library, 'utf8')).not.toContain('schemaSteps');
      expect(fs.readFileSync(library, 'utf8')).toContain('| Solaris\n| 224\n');
      // Genau zwei Fragen, keine Fehlermeldung des Speicherns dazwischen.
      expect((await fragen(app)).map((f) => f.type)).toEqual(['warning', 'warning']);

      // AK3 in der Kartei-Form: Ein Umbenennen ließe die Werte der Karteikarten verwaisen.
      await antworte(app, 2);
      await bearbeite(app, page, authors, 'name: born');
      await fuegeEin(page, 'name: born', 'Date');
      await page.keyboard.press('Control+s');
      await expect.poll(async () => (await fragen(app)).length, { timeout: 15000 }).toBe(3);
      const dritte = (await fragen(app))[2];
      expect(dritte.message).toContain('«Authors»');
      expect(dritte.detail).toContain('Feld «born» umbenannt in «bornDate»');
      expect(fs.readFileSync(authors, 'utf8')).toBe(authorsVorher);

      // N4: «Nur den Text speichern» bleibt bei der allgemeinen Art; die Daten sind
      // nicht angepasst.
      expect(await belegZeilen(page, 'Library')).toEqual([
        [DE['database.definitionLog.kind.several'], 'title, pages, isbn', expect.any(String)],
      ]);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});

// 4T-002539 Teil B (Epic 3E-000267, F2 A, O9, O16, O17; AK3): DB-SCH-10 — «Als
// Schema-Änderung ausführen» in beiden Ablage-Formen und der Schema-Schritt ohne
// Rückfrage. Erst hier zeigt sich, dass die Verdrahtung der Rückfrage den
// Schema-Auftrag gibt, dass der Editor den neuen Stand übernimmt und dass die
// Übersicht den Schema-Stand des Speicherns zeigt.
function schemaStandVon(page, uebersicht, name) {
  return uebersicht
    .locator('tr')
    .filter({ has: page.locator('.db-overview-table-name', { hasText: name }) })
    .locator('.db-overview-table-schema');
}

test.describe('DB-SCH-10: geänderte Definition als Schema-Änderung ausführen (4T-002539)', () => {
  test('Umsortieren und Umbenennen ausgeführt, ein am Ende ergänztes Feld bekommt seinen Schritt ohne Rückfrage', async () => {
    const { wurzel, library, authors } = baueBereich();
    const lem = path.join(wurzel, 'Authors', 'Lem.md');
    const { page, app, userData } = await launchApp({ settings: { language: 'de' } });
    try {
      await bindeBereich(page, wurzel);
      await warteAufIndex(page);
      await ersetzeMeldungsFenster(app);
      const hinweis = page.locator('#statusbar-hint');

      // Tabellen-Form: pages vor title, ausgeführt samt Vorschau.
      await antworte(app, 0);
      await bearbeite(app, page, library, 'label: Pages');
      const umsortiert = fs
        .readFileSync(library, 'utf8')
        .replace(
          '    - name: title\n      label: Title\n    - name: pages\n      label: Pages\n',
          '    - name: pages\n      label: Pages\n    - name: title\n      label: Title\n',
        );
      await page.locator(SEL.editorContent0).click();
      await page.keyboard.press('Control+a');
      await page.keyboard.insertText(umsortiert);
      await page.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(library, 'utf8'), { timeout: 15000 })
        .toContain('|- id="r-00001"\n| 224\n| Solaris\n');
      const nachher = fs.readFileSync(library, 'utf8');
      expect(nachher).toContain('  schemaSteps:\n    - n: 1\n      op: moveField\n');
      // Der Beleg entsteht im selben Auftrag; er kann einen Augenblick nach der Tabellen-Datei stehen.
      const belegDatei = library.replace(/\.md$/, '.mddl');
      await expect
        .poll(() => (fs.existsSync(belegDatei) ? fs.readFileSync(belegDatei, 'utf8') : ''))
        .toContain('step="1"');
      const [erste, zweite] = await fragen(app);
      expect(erste.buttons[0]).toBe(DE['database.textChange.weg.ausfuehren']);
      expect(zweite.buttons).toEqual([DE['database.fields.confirm'], DE['database.fields.cancel']]);
      await expect(hinweis).toContainText(DE['database.textChange.executedHint']);
      await expect(page.locator(SEL.dirtyTab0)).toHaveCount(0);

      // Kartei-Form: born umbenannt und ausgeführt; die Karteikarte trägt den neuen Namen.
      await bearbeite(app, page, authors, 'name: born');
      await fuegeEin(page, 'name: born', 'Date');
      await page.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(lem, 'utf8'), { timeout: 15000 })
        .toContain('bornDate: 1921');
      expect(fs.readFileSync(authors, 'utf8')).toContain('      op: renameField\n');
      expect(await fragen(app)).toHaveLength(4);

      // Ein am Ende ergänztes Feld der Kartei-Form: keine Rückfrage, ein Schritt mit der
      // nächsten Nummer. (In der Tabellen-Form fragt hier die Regel-Wirkung, weil den
      // Datensätzen die Zelle des neuen Feldes fehlt; Fall N2 unten.)
      await expect(page.locator(SEL.editorContent0)).toContainText('op: renameField');
      await fuegeEin(page, 'type: number', '\n    - name: country');
      await page.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(authors, 'utf8'), { timeout: 15000 })
        .toContain('    - n: 2\n      op: addField\n');
      expect(await fragen(app)).toHaveLength(4);
      await expect(page.locator(SEL.editorContent0)).toContainText('op: addField');

      // N2: Ein am Ende ergänztes Feld der Tabellen-Form fragt wegen der fehlenden Zelle;
      // «Als Schema-Änderung ausführen» ergänzt die Zellen und trägt den Schritt ein.
      await bearbeite(app, page, library, 'label: Title');
      await fuegeEin(page, 'label: Title', '\n    - name: isbn');
      await page.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(library, 'utf8'), { timeout: 15000 })
        .toContain('|- id="r-00001"\n| 224\n| Solaris\n|\n');
      expect(fs.readFileSync(library, 'utf8')).toContain('    - n: 2\n      op: addField\n');
      const alle = await fragen(app);
      expect(alle).toHaveLength(6);
      expect(alle[4].buttons).toEqual([
        DE['database.textChange.weg.ausfuehren'],
        DE['database.textChange.weg.speichern'],
        DE['database.textChange.weg.abbrechen'],
      ]);
      await expect(page.locator(SEL.dirtyTab0)).toHaveCount(0);

      // N4: Die Pflicht-Angabe im Text mit «Speichern» (Regel-Wirkung: dem Datensatz
      // fehlt die isbn) trägt ihren Schritt; der Beleg nennt Art, Feld und Zahl.
      await expect(page.locator(SEL.editorContent0)).toContainText('op: addField');
      await fuegeEin(page, '- name: isbn', '\n      required: true');
      await page.keyboard.press('Control+s');
      await expect
        .poll(() => fs.readFileSync(library, 'utf8'), { timeout: 15000 })
        .toContain('    - n: 3\n      op: setRequired\n      field: isbn\n');
      const pflicht = (await fragen(app))[6];
      expect(pflicht.buttons).toEqual([
        DE['database.textChange.weg.speichern'],
        DE['database.textChange.weg.abbrechen'],
      ]);
      await expect(page.locator(SEL.dirtyTab0)).toHaveCount(0);

      // N4: Die Liste «Änderungen der Definition» nennt Art und Feld wie der geführte Weg.
      const art = (k) => DE[`database.definitionLog.kind.${k}`];
      const libraryZeilen = await belegZeilen(page, 'Library');
      expect(libraryZeilen.map((z) => z.slice(0, 2))).toEqual([
        [art('required'), 'isbn'],
        [art('added'), 'isbn'],
        [art('reordered'), 'title, pages'],
      ]);
      expect(libraryZeilen[0][2]).toContain('1 Datensatz regelwidrig');
      expect((await belegZeilen(page, 'Authors')).map((z) => z.slice(0, 2))).toEqual([
        [art('added'), 'country'],
        [art('renamed'), 'born → bornDate'],
      ]);

      // Die Übersicht zeigt den höheren Schema-Stand.
      const uebersicht = page.locator(UEBERSICHT);
      await page.evaluate(() => {
        document.dispatchEvent(
          new CustomEvent('scg:open-system-page', { detail: { pageId: 'database-overview' } }),
        );
      });
      await expect
        .poll(
          async () => {
            await uebersicht.locator('.db-overview-refresh').click();
            return schemaStandVon(page, uebersicht, 'Authors').textContent();
          },
          { timeout: 30000, intervals: [500] },
        )
        .toBe('2');
      await expect(schemaStandVon(page, uebersicht, 'Library')).toHaveText('3');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});
