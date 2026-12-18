// 4T-002400 (Epic 3E-000267, F2 A, F12 A; AK3, AK4): DB-SCH-01 — der Beleg einer
// geänderten Definition beim Speichern im Editor und die Liste «Änderungen der
// Definition» in der Übersicht der Datenbank, in der realen Anordnung.
//
// **Warum es diesen Fall geben muss, obwohl die Unit-Fälle grün sind.** Der
// Beleg entsteht im Haupt-Prozess nach dem Schreiben, mit der Sperr-Verwaltung,
// dem Zähler und dem Anmeldenamen der Verdrahtung, und die Liste reist über den
// Kanal `database:definitionsBelege` und die Brücke des Anzeige-Prozesses in die
// Übersicht. Die Unit-Fälle stellen Sicht und Kanal-Nachbarn; nur hier zeigt
// sich, dass ein Speichern im Editor die Zeile in der Übersicht erzeugt.
//
// **Der Aufbau ist nicht der Gegenstand** (test/README.md): Der Bereich wird über
// den Weg gebunden, den die Anwendung von außen anbietet, und die Übersicht über
// das allgemeine Seiten-Ereignis geöffnet (Muster `datenbank-kartei.spec.js`).
//
// **Sprachfrei geprüft**: Benutzer und Feld stammen aus dem System und dem
// angelegten Bestand; die Art wird gegen alle fünf Sprachfassungen gemessen.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, oeffneDokumentImFenster } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const { LOCALE_CODES } = require('../../../src/shared/locales.js');

const PANE = '.pane-group[data-pane="0"]';
const UEBERSICHT = `${PANE} .pane-system .db-overview-page`;

function inAllenSprachen(key) {
  return LOCALE_CODES.map((code) => require(`../../../src/i18n/${code}.json`)[key]);
}

// 4T-002854: ein Muster, das den Satz zu `key` mit `{n}` = 1 in genau einer der
// Sprachen als ganzen Text zulässt; scheitert die Zusicherung, nennt die Meldung
// den tatsächlichen Text.
function einSatzInAllenSprachen(key) {
  const saetze = inAllenSprachen(key).map((s) => s.replace('{n}', '1'));
  const roh = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^(?:${saetze.map(roh).join('|')})$`);
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht kippen */
  }
}

// Der Anmeldename, wie ihn die Herkunft des Haupt-Prozesses liest
// (`src/main/herkunft.js`: `os.userInfo().username`, getrimmt).
function eigenerAnmeldename() {
  return os.userInfo().username.trim();
}

// Ein Datenbank-Bereich ohne Rollen mit einer Tabelle in Tabellen-Form
// («Library», ein Datensatz) und einer Kartei-Tabelle («Authors», eine
// Karteikarte im Ordner der Tabelle).
function baueBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-db-schema-'));
  fs.writeFileSync(
    path.join(wurzel, 'Datenbank.md'),
    ['---', 'db-database:', '  name: Bibliothek', '---', ''].join('\n'),
    'utf8',
  );
  const library = path.join(wurzel, 'Library.md');
  const zeilen = ['---', 'db-table:', '  lastId: 1', '  fields:', '    - name: title'];
  zeilen.push('      label: Title', '    - name: pages', '      label: Pages', '---', '');
  zeilen.push('```perspective-records', '|- id="r-00001"', '| Solaris', '| 224', '```', '');
  fs.writeFileSync(library, zeilen.join('\n'), 'utf8');
  fs.mkdirSync(path.join(wurzel, 'Authors'));
  const authors = path.join(wurzel, 'Authors', 'Authors.md');
  const kartei = ['---', 'db-table:', '  storage: cards', '  fields:', '    - name: name'];
  kartei.push('      label: Name', '---', '', 'Je Autor eine Karteikarte.', '');
  fs.writeFileSync(authors, kartei.join('\n'), 'utf8');
  const karte = path.join(wurzel, 'Authors', 'Lem.md');
  fs.writeFileSync(karte, ['---', 'db-record: r-00001', 'name: Lem', '---', ''].join('\n'), 'utf8');
  return { wurzel, library, authors, karte };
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

// Die Übersicht holt ihre Auskunft beim Öffnen einmal; bis beide Tabellen
// dastehen, wird über «Aktualisieren» neu geholt.
async function warteAufTabellen(uebersicht) {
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

// Die Zeilen der Liste «Änderungen der Definition» einer Tabelle, je als Liste
// ihrer Zellen-Texte.
async function aenderungenVon(page, uebersicht, name) {
  const zeile = uebersicht.locator('tr').filter({
    has: page.locator('.db-overview-table-name', { hasText: name }),
  });
  await zeile.locator('.db-overview-definition-log').click();
  const abschnitt = uebersicht.locator('.db-definition-log');
  await expect(abschnitt.locator('.db-definition-log-subject')).toContainText(`«${name}»`);
  await expect(
    abschnitt.locator('.db-definition-log-table, .db-definition-log-none').first(),
  ).toBeVisible({ timeout: 15000 });
  return abschnitt
    .locator('.db-definition-log-row')
    .evaluateAll((zeilen) => zeilen.map((z) => [...z.children].map((c) => c.textContent)));
}

// Öffnet ein Dokument in der Quelltext-Ansicht im Bearbeiten-Modus.
async function bearbeite(app, page, datei, text) {
  await oeffneDokumentImFenster(app, page, datei);
  await page.locator(SEL.viewBtn('source')).click();
  const editor = page.locator(SEL.editorContent0);
  // Der Bearbeiten-Modus gilt je Reiter; gemessen wird am Knopf, nicht am
  // Editor, weil dessen Zustand dem Wechsel der Reiter nachläuft.
  const stift = page.locator(SEL.btnEdit);
  await expect(stift).toBeVisible();
  if (!(await stift.evaluate((knopf) => knopf.classList.contains('active')))) await stift.click();
  await expect(stift).toHaveClass(/\bactive\b/);
  await expect(editor).toHaveAttribute('contenteditable', 'true');
  await expect(editor).toContainText(text);
}

// Ans Ende einer Zeile des Editors springen, die den Text enthält, dort tippen
// und speichern; gewartet wird, bis die Datei den neuen Stand trägt.
async function aendereUndSpeichere(page, datei, zeilenText, zusatz, erwartet) {
  await page.locator(`${SEL.editorContent0} .cm-line`, { hasText: zeilenText }).first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(zusatz);
  await page.keyboard.press('Control+s');
  await expect.poll(() => fs.readFileSync(datei, 'utf8'), { timeout: 15000 }).toContain(erwartet);
}

function definitionsBelege(datei) {
  const beleg = datei.replace(/\.md$/, '.mddl');
  if (!fs.existsSync(beleg)) return 0;
  return (fs.readFileSync(beleg, 'utf8').match(/kind="definition"/g) || []).length;
}

test.describe('DB-SCH-01: Beleg einer geänderten Definition beim Speichern (4T-002400)', () => {
  test('eine geänderte Beschriftung ergibt eine Zeile in der Liste, eine Umformatierung keine', async () => {
    const { wurzel, library, authors, karte } = baueBereich();
    const anmeldename = eigenerAnmeldename();
    const geaendert = inAllenSprachen('database.definitionLog.kind.changed');
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const vorab = await oeffneUebersicht(page);
      await warteAufTabellen(vorab);

      // AK3: Beschriftung eines Feldes in «Library» ändern und speichern.
      await bearbeite(app, page, library, 'label: Pages');
      await aendereUndSpeichere(page, library, 'label: Pages', ' total', 'label: Pages total');
      await expect.poll(() => definitionsBelege(library), { timeout: 15000 }).toBe(1);

      // Allein Leerraum hinter einem Wert: der Stand der Definition bleibt gleich.
      await aendereUndSpeichere(page, library, 'label: Pages total', '  ', 'Pages total  \n');
      expect(definitionsBelege(library)).toBe(1);

      // AK3 in der Kartei-Form: Der Beleg steht an der Tabellen-Datei, keine
      // Karteikarte bekommt einen.
      await bearbeite(app, page, authors, 'label: Name');
      await aendereUndSpeichere(
        page,
        authors,
        'label: Name',
        ' of author',
        'label: Name of author',
      );
      await expect.poll(() => definitionsBelege(authors), { timeout: 15000 }).toBe(1);
      expect(fs.existsSync(karte.replace(/\.md$/, '.mddl'))).toBe(false);

      // AK4: Die Übersicht zeigt je Tabelle die eine Zeile.
      const uebersicht = await oeffneUebersicht(page);
      await warteAufTabellen(uebersicht);
      const library1 = await aenderungenVon(page, uebersicht, 'Library');
      expect(library1).toHaveLength(1);
      const [, benutzer, art, feld] = library1[0];
      expect(benutzer).toBe(anmeldename);
      expect(geaendert).toContain(art);
      expect(feld).toBe('pages');
      const authors1 = await aenderungenVon(page, uebersicht, 'Authors');
      expect(authors1).toHaveLength(1);
      expect(authors1[0][3]).toBe('name');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});

// 4T-002534 (Epic 3E-000267, F1 A, F3 B, F4 A; AK2 bis AK4): DB-SCH-02 — ein Feld
// über den Abschnitt «Felder» der Übersicht in der Mitte hinzufügen und ein Feld
// verschieben, in Tabellen- und Kartei-Form. Erst hier laufen Oberfläche, Brücke,
// Kanal, Schema-Auftrag, Sperren und Absichts-Protokoll der Verdrahtung zusammen.

// Die Zeile einer Tabelle in der Übersicht und ihr Abschnitt «Felder».
async function felderVon(page, uebersicht, name) {
  const zeile = uebersicht.locator('tr').filter({
    has: page.locator('.db-overview-table-name', { hasText: name }),
  });
  await zeile.locator('.db-overview-fields').click();
  const abschnitt = uebersicht.locator('.db-fields');
  await expect(abschnitt.locator('.db-fields-subject')).toContainText(`«${name}»`);
  await expect(abschnitt.locator('.db-fields-table')).toBeVisible({ timeout: 15000 });
  return abschnitt;
}

// Vorschau abwarten, wahlweise den Vorgabewert annehmen, bestätigen und warten,
// bis die Liste neu gelesen ist.
async function bestaetige(abschnitt, { vorgabe = false } = {}) {
  await expect(abschnitt.locator('.db-fields-preview')).toBeVisible({ timeout: 15000 });
  if (vorgabe) {
    await abschnitt.locator('.db-fields-preview-default-box').check();
    await expect(abschnitt.locator('.db-fields-preview-default-box')).toBeChecked();
  }
  await abschnitt.locator('.db-fields-confirm').click();
  await expect(abschnitt.locator('.db-fields-message:not(.db-fields-error)')).toBeVisible({
    timeout: 15000,
  });
}

async function fuegeHinzu(abschnitt, name, stelle, vorgabe = null) {
  await abschnitt.locator('.db-fields-add-open').click();
  await abschnitt.locator('.db-fields-add-name').fill(name);
  await abschnitt.locator('.db-fields-add-position').selectOption(String(stelle));
  if (vorgabe !== null) await abschnitt.locator('.db-fields-add-default').fill(vorgabe);
  await abschnitt.locator('.db-fields-add-preview').click();
}

async function verschiebe(page, abschnitt, feld, richtung) {
  const zeile = abschnitt.locator('.db-fields-row').filter({
    has: page.locator('.db-fields-name', { hasText: new RegExp(`^${feld}$`) }),
  });
  await zeile.locator(richtung === 'up' ? '.db-fields-up' : '.db-fields-down').click();
}

async function feldNamen(abschnitt) {
  return abschnitt.locator('.db-fields-name').allTextContents();
}

test.describe('DB-SCH-02: Feld hinzufügen und verschieben über den Abschnitt «Felder» (4T-002534)', () => {
  test('Tabellen-Form zieht die Zellen mit, Kartei-Form schreibt nur mit Zustimmung', async () => {
    const { wurzel, library, authors, karte } = baueBereich();
    const karteVorher = fs.readFileSync(karte, 'utf8');
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      await warteAufTabellen(uebersicht);

      // AK2: «isbn» in der Mitte von «Library»; der Datensatz bekommt die leere Zelle.
      let felder = await felderVon(page, uebersicht, 'Library');
      await fuegeHinzu(felder, 'isbn', 1);
      // 4T-002854 (AK2): der volle Satz statt der Ziffer allein.
      await expect(felder.locator('.db-fields-preview-records')).toHaveText(
        einSatzInAllenSprachen('database.fields.preview.records.one'),
      );
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['title', 'isbn', 'pages']);
      expect(fs.readFileSync(library, 'utf8')).toContain('|- id="r-00001"\n| Solaris\n|\n| 224');

      // AK4: «pages» nach oben; die Zelle wandert mit.
      await verschiebe(page, felder, 'pages', 'up');
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['title', 'pages', 'isbn']);
      expect(fs.readFileSync(library, 'utf8')).toContain('|- id="r-00001"\n| Solaris\n| 224\n|');
      expect(definitionsBelege(library)).toBe(2);

      // Kartei-Form: «country» ohne Zustimmung, keine Karteikarte wird geschrieben.
      felder = await felderVon(page, uebersicht, 'Authors');
      await fuegeHinzu(felder, 'country', 0, 'unknown');
      await expect(felder.locator('.db-fields-preview-cards')).toBeVisible({ timeout: 15000 });
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['country', 'name']);
      expect(fs.readFileSync(karte, 'utf8')).toBe(karteVorher);

      // AK3: «language» mit Vorgabewert und Zustimmung; die Karteikarte trägt ihn.
      await fuegeHinzu(felder, 'language', 2, 'en');
      await bestaetige(felder, { vorgabe: true });
      await expect.poll(() => fs.readFileSync(karte, 'utf8')).toContain('language: en');

      // AK4 in der Kartei-Form: Umsortieren ändert allein die Definition.
      const karteDanach = fs.readFileSync(karte, 'utf8');
      await verschiebe(page, felder, 'name', 'up');
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['name', 'country', 'language']);
      expect(fs.readFileSync(karte, 'utf8')).toBe(karteDanach);
      expect(definitionsBelege(authors)).toBe(3);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});

// 4T-002535 (Epic 3E-000267, F5 A, F6 A, O12, O13; AK2 bis AK5): DB-SCH-03 — ein
// Feld über den Abschnitt «Felder» umbenennen, in Tabellen- und Kartei-Form. Die
// Vorschau nennt die Fundstellen der Maske, der Abfrage-Datei und der Sicht,
// dazu die Abfrage über den Kartei-Ordner als mögliche Fundstelle; nach der
// Bestätigung tragen Definition, Maske, Abfrage, Sicht und Karteikarte den neuen
// Namen, die Datensatz-Zeile und die mögliche Fundstelle bleiben zeichengleich.

function schreibe(datei, zeilen) {
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  fs.writeFileSync(datei, zeilen.join('\n'), 'utf8');
  return datei;
}

function baueUmbenennBereich() {
  const b = baueBereich();
  const w = b.wurzel;
  b.maske = schreibe(path.join(w, 'Library Form.md'), [
    '---',
    'db-form:',
    '  table: Library',
    '---',
    '',
    'Seiten: {{field:pages}}, Lesezeit {{value:pages / 40}}',
    '',
  ]);
  b.abfrage = schreibe(path.join(w, 'Long Books.md'), [
    '---',
    'db-query:',
    'minpages: 100',
    '---',
    '',
    '```perspective-query',
    'TABLE RECORDS title, pages FROM "Library" WHERE pages > this.minpages',
    '```',
    '',
  ]);
  schreibe(b.authors, [
    '---',
    'db-table:',
    '  storage: cards',
    '  fields:',
    '    - name: name',
    '      label: Name',
    '    - name: born',
    '      type: number',
    '  views:',
    '    - Books by this author',
    '---',
    '',
    'Je Autor eine Karteikarte.',
    '',
  ]);
  schreibe(b.karte, [
    '---',
    'db-record: r-00001',
    'name: Lem',
    'born: 1921',
    '---',
    '',
    'Text.',
    '',
  ]);
  b.sicht = schreibe(path.join(w, 'Authors', 'Books by this author.md'), [
    '---',
    'db-query:',
    '---',
    '',
    '```perspective-query',
    'TABLE RECORDS title FROM "Library" WHERE pages > this.born',
    '```',
    '',
  ]);
  b.liste = schreibe(path.join(w, 'Autoren-Liste.md'), [
    '# Autoren',
    '',
    '```perspective-query',
    'LIST FROM "Authors" WHERE born > 1900',
    '```',
    '',
  ]);
  return b;
}

async function benenneUm(page, abschnitt, feld, neu) {
  const zeile = abschnitt.locator('.db-fields-row').filter({
    has: page.locator('.db-fields-name', { hasText: new RegExp(`^${feld}$`) }),
  });
  await zeile.locator('.db-fields-rename').click();
  await abschnitt.locator('.db-fields-rename-name').fill(neu);
  await abschnitt.locator('.db-fields-rename-preview').click();
  await expect(abschnitt.locator('.db-fields-preview')).toBeVisible({ timeout: 15000 });
}

async function fundstellenDateien(abschnitt, liste) {
  return abschnitt.locator(`${liste} .db-fields-place-file`).allTextContents();
}

test.describe('DB-SCH-03: Feld umbenennen über den Abschnitt «Felder» (4T-002535)', () => {
  test('Vorschau nennt die Fundstellen, danach tragen alle den neuen Namen', async () => {
    const b = baueUmbenennBereich();
    const listeVorher = fs.readFileSync(b.liste, 'utf8');
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, b.wurzel);
      const uebersicht = await oeffneUebersicht(page);
      await warteAufTabellen(uebersicht);

      // Tabellen-Form: «pages» in «pageCount»; Maske und Abfrage-Datei werden genannt.
      let felder = await felderVon(page, uebersicht, 'Library');
      await benenneUm(page, felder, 'pages', 'pageCount');
      const orte = await fundstellenDateien(
        felder,
        '.db-fields-places-list:not(.db-fields-possible-list)',
      );
      expect(orte.filter((d) => d === 'Library Form.md')).toHaveLength(2);
      expect(orte.filter((d) => d === 'Long Books.md')).toHaveLength(2);
      expect(
        orte.filter((d) => d === path.join('Authors', 'Books by this author.md')),
      ).toHaveLength(1);
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['title', 'pageCount']);
      const library = fs.readFileSync(b.library, 'utf8');
      expect(library).toContain('    - name: pageCount\n');
      expect(library).toContain('|- id="r-00001"\n| Solaris\n| 224');
      expect(fs.readFileSync(b.maske, 'utf8')).toContain(
        'Seiten: {{field:pageCount}}, Lesezeit {{value:pageCount / 40}}',
      );
      expect(fs.readFileSync(b.abfrage, 'utf8')).toContain(
        'TABLE RECORDS title, pageCount FROM "Library" WHERE pageCount > this.minpages',
      );
      expect(definitionsBelege(b.library)).toBe(1);

      // Kartei-Form: «born» in «birthDate»; die Sicht wird mitgeschrieben, die
      // Abfrage über den Kartei-Ordner steht als mögliche Fundstelle da.
      felder = await felderVon(page, uebersicht, 'Authors');
      await benenneUm(page, felder, 'born', 'birthDate');
      // 4T-002854 (AK2): der volle Satz statt der Ziffer allein.
      await expect(felder.locator('.db-fields-preview-cards')).toHaveText(
        einSatzInAllenSprachen('database.fields.rename.cards.one'),
      );
      expect(await fundstellenDateien(felder, '.db-fields-possible-list')).toEqual([
        'Autoren-Liste.md',
      ]);
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['name', 'birthDate']);
      expect(fs.readFileSync(b.karte, 'utf8')).toBe(
        ['---', 'db-record: r-00001', 'name: Lem', 'birthDate: 1921', '---', '', 'Text.', ''].join(
          '\n',
        ),
      );
      expect(fs.readFileSync(b.sicht, 'utf8')).toContain('WHERE pageCount > this.birthDate');
      expect(fs.readFileSync(b.liste, 'utf8')).toBe(listeVorher);
      expect(fs.existsSync(b.karte.replace(/\.md$/, '.mddl'))).toBe(false);
      expect(definitionsBelege(b.authors)).toBe(1);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(b.wurzel);
    }
  });
});

// 4T-002536 (Epic 3E-000267, F7 A; AK1, AK5): DB-SCH-04 — den Typ eines Feldes über
// den Abschnitt «Felder» wechseln. Die Vorschau nennt die Zahl der im neuen Typ
// ungültigen Werte; nach der Bestätigung steht jede Datensatz-Zeile zeichengleich,
// und die Lese-Ansicht der Tabellen-Datei zeigt den ungültigen Wert markiert und
// mit unverändertem Text. Gemessen wird sprachfrei: der Satz der Vorschau gegen
// alle fünf Sprachfassungen, die Markierung an Klasse und Befund-Code der Zelle.

async function wechsleTyp(page, abschnitt, feld, typ) {
  const zeile = abschnitt.locator('.db-fields-row').filter({
    has: page.locator('.db-fields-name', { hasText: new RegExp(`^${feld}$`) }),
  });
  await zeile.locator('.db-fields-change-type').click();
  await abschnitt.locator('.db-fields-type-new').selectOption(typ);
  await abschnitt.locator('.db-fields-type-preview-open').click();
  await expect(abschnitt.locator('.db-fields-preview')).toBeVisible({ timeout: 15000 });
}

test.describe('DB-SCH-04: Typ eines Feldes wechseln über den Abschnitt «Felder» (4T-002536)', () => {
  test('Vorschau nennt die ungültigen Werte, danach stehen sie unverändert und markiert', async () => {
    const b = baueBereich();
    schreibe(b.library, [
      '---',
      'db-table:',
      '  lastId: 2',
      '  fields:',
      '    - name: title',
      '    - name: acquired',
      '---',
      '',
      '```perspective-records',
      '|- id="r-00001"',
      '| The Name of the Rose',
      '| 2019-03-14',
      '|- id="r-00002"',
      '| Solaris',
      '| 1999',
      '```',
      '',
    ]);
    const datensaetze = (text) => text.slice(text.indexOf('```perspective-records'));
    const vorher = datensaetze(fs.readFileSync(b.library, 'utf8'));
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, b.wurzel);
      const uebersicht = await oeffneUebersicht(page);
      await warteAufTabellen(uebersicht);

      // AK1: «acquired» wird Zahl; die Vorschau nennt einen ungültigen Wert.
      const felder = await felderVon(page, uebersicht, 'Library');
      await wechsleTyp(page, felder, 'acquired', 'number');
      const satz = await felder.locator('.db-fields-type-invalid').textContent();
      expect(
        inAllenSprachen('database.fields.changeType.invalid.one').map((s) => s.replace('{n}', '1')),
      ).toContain(satz);
      await bestaetige(felder);
      await expect
        .poll(() => felder.locator('.db-fields-type').allTextContents())
        .toEqual(['string', 'number']);
      const nachher = fs.readFileSync(b.library, 'utf8');
      expect(nachher).toContain('    - name: acquired\n      type: number\n');
      expect(datensaetze(nachher)).toBe(vorher);
      expect(definitionsBelege(b.library)).toBe(1);

      // AK5: Die Lese-Ansicht markiert den ungültigen Wert mit unverändertem Text.
      await oeffneDokumentImFenster(app, page, b.library);
      await page.locator(SEL.viewBtn('rendered')).click();
      const block = page.locator(SEL.markdownBody0).locator('.perspective-records').first();
      await expect(block).toBeVisible({ timeout: 15000 });
      const fehler = block.locator('td.prc-error');
      await expect(fehler).toHaveCount(1);
      await expect(fehler).toHaveText('2019-03-14');
      await expect(fehler).toHaveAttribute('data-rec-err', 'invalidNumber');
      await expect(block.locator('tr[data-rec-id="r-00002"] td.prc-type-number')).toHaveText(
        /1999/,
      );
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(b.wurzel);
    }
  });
});

// 4T-002537 (Epic 3E-000267, F8 B; AK1, AK2): DB-SCH-05 — ein Feld in der Mitte
// über den Abschnitt «Felder» löschen. Die Vorschau nennt die Zahl der gefüllten
// Werte und die Abfrage-Datei, die das Feld nennt; nach der Bestätigung rücken die
// folgenden Zellen nach, die Abfrage-Datei bleibt zeichengleich, die Einzel-Maske
// zeigt das Feld nicht mehr und jeden übrigen Wert an seinem Platz, und die Liste
// «Änderungen der Definition» zeigt den Beleg mit Art, Feld und Umfang. Gemessen
// wird sprachfrei gegen alle fünf Sprachfassungen.

const MASKE = `${PANE} .pane-system .db-form-page`;

async function loescheFeld(page, abschnitt, feld) {
  const zeile = abschnitt.locator('.db-fields-row').filter({
    has: page.locator('.db-fields-name', { hasText: new RegExp(`^${feld}$`) }),
  });
  await zeile.locator('.db-fields-delete').click();
  await abschnitt.locator('.db-fields-delete-preview-open').click();
  await expect(abschnitt.locator('.db-fields-preview')).toBeVisible({ timeout: 15000 });
}

test.describe('DB-SCH-05: Feld löschen über den Abschnitt «Felder» (4T-002537)', () => {
  test('Vorschau nennt Werte und Verwendung, danach steht jeder Wert bei seinem Feld', async () => {
    const b = baueBereich();
    schreibe(b.library, [
      '---',
      'db-table:',
      '  lastId: 2',
      '  fields:',
      '    - name: title',
      '    - name: onLoan',
      '      type: boolean',
      '    - name: note',
      '---',
      '',
      '```perspective-records',
      '|- id="r-00001"',
      '| Solaris',
      '| x',
      '| Klassiker',
      '|- id="r-00002"',
      '| Erdsee',
      '| ',
      '| Lieblingsbuch',
      '```',
      '',
    ]);
    const abfrage = schreibe(path.join(b.wurzel, 'Loaned Books.md'), [
      '---',
      'db-query:',
      '---',
      '',
      '```perspective-query',
      'TABLE RECORDS title, onLoan FROM "Library"',
      '```',
      '',
    ]);
    const abfrageVorher = fs.readFileSync(abfrage, 'utf8');
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, b.wurzel);
      const uebersicht = await oeffneUebersicht(page);
      await warteAufTabellen(uebersicht);

      // AK1: Die Vorschau nennt den einen gefüllten Wert und die Abfrage-Datei.
      const felder = await felderVon(page, uebersicht, 'Library');
      await loescheFeld(page, felder, 'onLoan');
      const satz = await felder.locator('.db-fields-delete-values').textContent();
      expect(
        inAllenSprachen('database.fields.delete.values.one').map((s) => s.replace('{n}', '1')),
      ).toContain(satz);
      expect(await fundstellenDateien(felder, '.db-fields-places-list')).toContain(
        'Loaned Books.md',
      );
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['title', 'note']);
      const nachher = fs.readFileSync(b.library, 'utf8');
      expect(nachher).not.toContain('name: onLoan');
      expect(nachher).toContain('|- id="r-00001"\n| Solaris\n| Klassiker\n|- id="r-00002"');
      expect(nachher).toContain('|- id="r-00002"\n| Erdsee\n| Lieblingsbuch\n```');
      expect(fs.readFileSync(abfrage, 'utf8')).toBe(abfrageVorher);
      expect(definitionsBelege(b.library)).toBe(1);

      // AK1: Die Einzel-Maske zeigt das Feld nicht mehr und die übrigen Werte an ihrem Platz.
      await page.evaluate(
        ({ filePath, recordId }) => {
          document.dispatchEvent(
            new CustomEvent('scg:open-form', { detail: { filePath, recordId } }),
          );
        },
        { filePath: b.library, recordId: 'r-00002' },
      );
      const maske = page.locator(MASKE);
      await expect(maske.locator('.db-form-field[data-field="note"]')).toContainText(
        'Lieblingsbuch',
        { timeout: 20000 },
      );
      await expect(maske.locator('.db-form-field[data-field="title"]')).toContainText('Erdsee');
      await expect(maske.locator('.db-form-field[data-field="onLoan"]')).toHaveCount(0);

      // AK2: Die Liste «Änderungen der Definition» zeigt Art, Feld und Umfang.
      const zweite = await oeffneUebersicht(page);
      await warteAufTabellen(zweite);
      const belege = await aenderungenVon(page, zweite, 'Library');
      expect(belege).toHaveLength(1);
      const [, , art, feld, umfang] = belege[0];
      expect(inAllenSprachen('database.definitionLog.kind.deleted')).toContain(art);
      expect(feld).toBe('onLoan');
      const entfernt = inAllenSprachen('database.definitionLog.scope.removed.one').map((s) =>
        s.replace('{n}', '1'),
      );
      expect(entfernt.some((s) => umfang.includes(s))).toBe(true);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(b.wurzel);
    }
  });
});

// Nacharbeit vom 2026-11-05 (4T-002534, AK5): DB-SCH-06 — der Weg vom
// ungespeicherten Stand im Editor bis zur Abweisung des Schema-Auftrags. Die
// Unit-Fälle stellen die Naht `ungespeichert`; erst hier meldet der Editor den
// Puffer über die Brücke an den Index des Haupt-Prozesses, und die Verdrahtung
// fragt ihn beim Handgriff ab.
test.describe('DB-SCH-06: ungespeicherte Tabellen-Datei hält den Handgriff auf (4T-002534)', () => {
  test('die Vorschau meldet die Datei, nichts ist geschrieben', async () => {
    const { wurzel, library } = baueBereich();
    const vorher = fs.readFileSync(library, 'utf8');
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      await bearbeite(app, page, library, '| Solaris');
      await page
        .locator(`${SEL.editorContent0} .cm-line`, { hasText: '| Solaris' })
        .first()
        .click();
      await page.keyboard.press('End');
      await page.keyboard.type(' ungespeichert');

      const uebersicht = await oeffneUebersicht(page);
      await warteAufTabellen(uebersicht);
      const felder = await felderVon(page, uebersicht, 'Library');
      await felder.locator('.db-fields-add-open').click();
      await felder.locator('.db-fields-add-name').fill('probe');
      // Die Meldung kommt erst mit «Vorschau», nicht schon beim Öffnen des Formulars.
      await expect(felder.locator('.db-fields-error')).toHaveCount(0);
      await felder.locator('.db-fields-add-preview').click();
      const meldung = felder.locator('.db-fields-error');
      await expect(meldung).toBeVisible({ timeout: 15000 });
      await expect(meldung).toContainText('Library.md');
      await expect(felder.locator('.db-fields-preview')).toHaveCount(0);
      expect(await feldNamen(felder)).toEqual(['title', 'pages']);
      expect(fs.readFileSync(library, 'utf8')).toBe(vorher);
      expect(definitionsBelege(library)).toBe(0);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});

// 4T-002538 (Epic 3E-000267, F1 A, F9 A; AK1, AK3, AK4): DB-SCH-07 — die
// Pflicht-Angabe eines Feldes über den Abschnitt «Felder» setzen. Die Vorschau nennt
// vor der Wirkung die Zahl der Datensätze, die dadurch regelwidrig werden; nach der
// Bestätigung steht allein die Definition geändert, jede Datensatz-Zeile
// zeichengleich, die Lese-Ansicht markiert die leere Pflicht-Zelle, und die
// Einzel-Maske verlangt den fehlenden Wert, bevor eine Änderung gespeichert wird.
// Gemessen wird sprachfrei gegen alle fünf Sprachfassungen.

function feldDerMaske(maske, name) {
  return maske.locator(`.db-form-field[data-field="${name}"]`);
}

test.describe('DB-SCH-07: Pflicht-Angabe setzen über den Abschnitt «Felder» (4T-002538)', () => {
  test('Vorschau nennt die Zahl, danach Markierung beim Lesen und Nachpflege in der Maske', async () => {
    const b = baueBereich();
    schreibe(b.library, [
      '---',
      'db-table:',
      '  lastId: 2',
      '  fields:',
      '    - name: title',
      '    - name: loanNote',
      '    - name: pages',
      '---',
      '',
      '```perspective-records',
      '|- id="r-00001"',
      '| Solaris',
      '| bei Anna',
      '| 224',
      '|- id="r-00002"',
      '| Erdsee',
      '| ',
      '| 300',
      '```',
      '',
    ]);
    const datensaetze = (text) => text.slice(text.indexOf('```perspective-records'));
    const vorher = datensaetze(fs.readFileSync(b.library, 'utf8'));
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, b.wurzel);
      const uebersicht = await oeffneUebersicht(page);
      await warteAufTabellen(uebersicht);

      // AK1: Die Vorschau nennt den einen Datensatz ohne Leihvermerk.
      const felder = await felderVon(page, uebersicht, 'Library');
      const zeile = felder.locator('.db-fields-row').filter({
        has: page.locator('.db-fields-name', { hasText: /^loanNote$/ }),
      });
      await zeile.locator('.db-fields-required').click();
      await felder.locator('.db-fields-required-preview-open').click();
      await expect(felder.locator('.db-fields-preview')).toBeVisible({ timeout: 15000 });
      const satz = await felder.locator('.db-fields-required-affected').textContent();
      expect(
        inAllenSprachen('database.fields.required.affected.one').map((s) => s.replace('{n}', '1')),
      ).toContain(satz);
      // AK3: Bis zur Bestätigung ist nichts geschrieben.
      expect(fs.readFileSync(b.library, 'utf8')).not.toContain('required');
      await bestaetige(felder);
      await expect
        .poll(() => fs.readFileSync(b.library, 'utf8'))
        .toContain('    - name: loanNote\n      required: true\n');
      expect(datensaetze(fs.readFileSync(b.library, 'utf8'))).toBe(vorher);
      expect(definitionsBelege(b.library)).toBe(1);

      // AK4: Die Lese-Ansicht markiert die leere Pflicht-Zelle des einen Buchs.
      await oeffneDokumentImFenster(app, page, b.library);
      await page.locator(SEL.viewBtn('rendered')).click();
      const block = page.locator(SEL.markdownBody0).locator('.perspective-records').first();
      await expect(block).toBeVisible({ timeout: 15000 });
      const fehler = block.locator('td.prc-error');
      await expect(fehler).toHaveCount(1);
      await expect(fehler).toHaveAttribute('data-rec-err', 'required');
      await expect(block.locator('tr[data-rec-id="r-00002"] td.prc-error')).toHaveCount(1);

      // AK4: Die Maske verlangt den Leihvermerk, bevor die Seitenzahl gespeichert wird.
      await page.evaluate(
        ({ filePath, recordId }) => {
          document.dispatchEvent(
            new CustomEvent('scg:open-form', { detail: { filePath, recordId } }),
          );
        },
        { filePath: b.library, recordId: 'r-00002' },
      );
      const maske = page.locator(MASKE);
      await expect(maske.locator('.db-form-edit')).toHaveCount(1, { timeout: 20000 });
      // Schon beim Lesen trägt die Maske die Markierung der leeren Pflicht-Zelle.
      const leihvermerk = feldDerMaske(maske, 'loanNote');
      await expect(leihvermerk).toHaveClass(/db-form-marked/);
      await expect(leihvermerk).toHaveAttribute('data-form-err', 'required');
      const stand = fs.readFileSync(b.library, 'utf8');
      await maske.locator('.db-form-edit').click();
      await feldDerMaske(maske, 'pages').locator('.db-form-input').fill('320');
      await maske.locator('.db-form-save').click();
      await expect(leihvermerk).toHaveClass(/db-form-rejected/, { timeout: 20000 });
      const meldung = await leihvermerk.locator('.db-form-message').textContent();
      const abweisung = inAllenSprachen('database.auftrag.auftragPflichtAngabeFehlt').map((s) =>
        s.split('{feld}').join('loanNote'),
      );
      expect(abweisung.some((s) => meldung.includes(s))).toBe(true);
      expect(fs.readFileSync(b.library, 'utf8')).toBe(stand);
      // Mit dem nachgetragenen Wert wird gespeichert.
      await feldDerMaske(maske, 'loanNote').locator('.db-form-input').fill('bei Bert');
      await maske.locator('.db-form-save').click();
      await expect
        .poll(() => fs.readFileSync(b.library, 'utf8'), { timeout: 20000 })
        .toContain('| Erdsee\n| bei Bert\n| 320\n');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(b.wurzel);
    }
  });
});

// 4T-002540 (Epic 3E-000267, F10 A, F12 A; AK2, AK3): DB-SCH-08 — Schema-Stand und
// Schema-Schritte. Zwei Handgriffe an «Library» tragen je einen Schritt in den
// Dateikopf ein; die Übersicht zeigt danach den Schema-Stand 2 und im Steckbrief
// die Schema-Version des Autors, die Liste «Änderungen der Definition» nennt je
// Zeile ihren Schritt. Erst hier zeigt sich, dass die Verdrahtung die Naht des
// Schema-Auftrags mit dem Eintrag der Schritte bestückt.
function schemaStandVon(page, uebersicht, name) {
  return uebersicht
    .locator('tr')
    .filter({ has: page.locator('.db-overview-table-name', { hasText: name }) })
    .locator('.db-overview-table-schema');
}

test.describe('DB-SCH-08: Schema-Stand und Schema-Schritte (4T-002540)', () => {
  test('zwei Handgriffe ergeben Schema-Stand 2, zwei Schritte im Dateikopf und die Schema-Version im Steckbrief', async () => {
    const { wurzel, library } = baueBereich();
    const steckbrief = path.join(wurzel, 'Datenbank.md');
    const steckbriefText = [
      '---',
      'db-database:',
      '  name: Bibliothek',
      "  schemaVersion: '1.0'",
      '---',
      '',
    ].join('\n');
    fs.writeFileSync(steckbrief, steckbriefText, 'utf8');
    const schritt = (n) =>
      inAllenSprachen('database.definitionLog.scope.step').map((s) => s.replace('{n}', String(n)));
    const { page, app, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const uebersicht = await oeffneUebersicht(page);
      await warteAufTabellen(uebersicht);
      // Ausgangsstand: keine Schritte, Schema-Stand 0; die Schema-Version steht im Steckbrief.
      await expect(schemaStandVon(page, uebersicht, 'Library')).toHaveText('0');
      await expect(uebersicht.locator('.db-overview-row-value', { hasText: /^1\.0$/ })).toHaveCount(
        1,
      );

      const felder = await felderVon(page, uebersicht, 'Library');
      await fuegeHinzu(felder, 'isbn', 1);
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['title', 'isbn', 'pages']);
      await verschiebe(page, felder, 'pages', 'up');
      await bestaetige(felder);
      await expect.poll(() => feldNamen(felder)).toEqual(['title', 'pages', 'isbn']);

      // Die Schritte im Dateikopf, mit Nummer, Art und Angaben.
      const text = fs.readFileSync(library, 'utf8');
      expect(text).toContain(
        '  schemaSteps:\n    - n: 1\n      op: addField\n      field:\n        name: isbn\n',
      );
      expect(text).toContain('      after: title\n    - n: 2\n      op: moveField\n      order:\n');
      expect(text).toContain('        - title\n        - pages\n        - isbn\n---\n');
      expect(fs.readFileSync(steckbrief, 'utf8')).toBe(steckbriefText);

      // Die Übersicht zeigt nach dem Neu-Holen den Schema-Stand 2.
      await expect
        .poll(
          async () => {
            await uebersicht.locator('.db-overview-refresh').click();
            return schemaStandVon(page, uebersicht, 'Library').textContent();
          },
          { timeout: 30000, intervals: [500] },
        )
        .toBe('2');
      await expect(schemaStandVon(page, uebersicht, 'Authors')).toHaveText('0');

      // Je Handgriff eine Zeile, jüngste zuerst, mit ihrem Schritt im Umfang.
      const zeilen = await aenderungenVon(page, uebersicht, 'Library');
      expect(zeilen).toHaveLength(2);
      expect(schritt(2).some((s) => zeilen[0][4].includes(s))).toBe(true);
      expect(schritt(1).some((s) => zeilen[1][4].includes(s))).toBe(true);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});
