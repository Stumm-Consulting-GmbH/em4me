// Nachstellen Fehler Nr. 11 (Aufgabe 4T-003208): Nach dem Verschieben eines
// Bildes in einen anderen Ordner zeigt ein Wiki-Verweis mit Ordner-Anteil ins
// Leere.
//
// **Zweck.** 4T-003208 (Bündel 3E-000494): Seit der Behebung prüft der Fall das
// Soll, also dass der Wiki-Verweis nach dem Verschieben auf den neuen Ort zeigt;
// bis dahin stellte er das gemeldete Fehlverhalten fest. Die beobachteten Werte
// stehen als Zeile «BELEG Nr. 11, Fall …» in der Ausgabe, und zwar vor den
// Erwartungen.
//
// **Weg in der Anwendung.** Die Lesekopie der Aufgabe nennt als Weg zum Fehler
// den Ablauf-Befehl `move` (src/main/workflows/workflow-file-steps.js,
// `verschieben` → `dateiBewegen` → `runCascade` → `applyLinkUpdatesForRename`);
// das Bereichs-Panel bietet nach ihrer Nachmessung kein Verschieben an. Der Fall
// startet deshalb einen Workflow mit `move "bilder/a.png" "ziel"` über den Knopf
// «Starten» über dem Block.
//
// **Vorbild** für Bereich, Workflow-Ordner, Start und Lauf-Stand:
// test/e2e/funktionen/workflow-datei-befehle-kartei.spec.js, Fall WF-KARTE-02
// (`Area_Settings.mdda` mit Workflow-Ordner, Bindung über
// `window.api.openAreaPath`, `oeffneDokumentImFenster`, Ansicht «live»,
// `.cm-wf-kopf` mit `.cm-wf-pruefung-ok` und `.cm-wf-starten`, Lauf-Stand aus
// der Begleitdatei über `mdd-store.js`). Die Bild-Bytes stammen aus
// test/e2e/funktionen/anlagen.spec.js (`PNG_BASE64`).
//
// **Soll nach der Festlegung zur Aufgabe** (src/shared/link-rewrite-pfad.js,
// `neuesZiel`): Wechselt das Bild den Ordner, schreibt der Nachzug einen
// Wiki-Verweis mit Ordner-Anteil auf den neuen Ort um, relativ zum Ordner des
// verweisenden Dokuments. Das Dokument liegt in der Wurzel des Bereichs; aus
// `![[bilder/a.png]]` wird deshalb `![[ziel/a.png]]`. Bis zur Behebung blieb der
// alte Ordner-Anteil vor dem neuen Dateinamen stehen, und der Verweis zeigte ins
// Leere. Der Markdown-Verweis im selben Dokument zieht wie bisher nach
// (`collectMdRewrites`, Zweig für den Ordnerwechsel); er steht als Gegenprobe
// darin.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, oeffneDokumentImFenster } = require('../helpers/app');
const { SEL } = require('../helpers/selectors');
const mddStore = require('../../../src/main/documents/mdd-store.js');

const PANE = '.pane-group[data-pane="0"]';

// 1×1-Bild, wörtlich aus test/e2e/funktionen/anlagen.spec.js.
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const NOTIZ = ['# Notiz', '', 'Wiki: ![[bilder/a.png]]', 'Md: ![Bild](bilder/a.png)', ''].join(
  '\n',
);

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht kippen */
  }
}

function workflowText(name, zeilen) {
  return [
    '---',
    'workflow: true',
    `name: ${name}`,
    '---',
    '',
    '```workflow',
    ...zeilen,
    '```',
    '',
  ].join('\n');
}

function laufStand(begleitdatei) {
  try {
    const parsed = mddStore.parseContainer(fs.readFileSync(begleitdatei, 'utf8'));
    return parsed.ok ? mddStore.getWorkflowRun(parsed.container) : null;
  } catch {
    return null;
  }
}

// Ein Bereich mit Workflow-Ordner (Aufbau wie `baueKarteiBereich` im Vorbild),
// dem Bild `bilder/a.png`, dem leeren Ziel-Ordner `ziel/`, dem verweisenden
// Dokument `Notiz.md` in der Wurzel und dem Workflow, der das Bild verschiebt.
function baueBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-fehler11-'));
  fs.writeFileSync(
    path.join(wurzel, 'Area_Settings.mdda'),
    JSON.stringify({ schemaVersion: 1, settings: { workflows: { folder: 'Workflows' } } }, null, 2),
    'utf8',
  );
  fs.mkdirSync(path.join(wurzel, 'bilder'));
  fs.mkdirSync(path.join(wurzel, 'ziel'));
  fs.mkdirSync(path.join(wurzel, 'Workflows'));
  fs.writeFileSync(path.join(wurzel, 'bilder', 'a.png'), Buffer.from(PNG_BASE64, 'base64'));
  fs.writeFileSync(path.join(wurzel, 'Notiz.md'), NOTIZ, 'utf8');
  fs.writeFileSync(
    path.join(wurzel, 'Workflows', 'Bild-Probe.md'),
    workflowText('Bild-Probe', ['move "bilder/a.png" "ziel"']),
    'utf8',
  );
  return wurzel;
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

// Den Workflow im Fenster öffnen und über «Starten» über dem Block laufen lassen.
async function starte(app, page, datei) {
  await oeffneDokumentImFenster(app, page, datei);
  await page.locator(SEL.viewBtn('live')).click();
  const kopf = page.locator(`${PANE} .pane-source .cm-wf-kopf`);
  await expect(kopf).toHaveCount(1);
  await expect(kopf.locator('.cm-wf-pruefung-ok')).toHaveCount(1);
  await kopf.locator('.cm-wf-starten').click();
}

// Das Ziel des ersten Wiki-Verweises auf ein Bild (`![[ziel]]`, ohne Alias und
// Anker), aufgelöst gegen den Ordner des Dokuments.
function wikiZiel(text, dokumentOrdner) {
  const m = /!\[\[([^\]|#\n]+)/.exec(text);
  if (!m) return { verweis: null, zielPfad: null, zielVorhanden: false };
  const zielPfad = path.join(dokumentOrdner, m[1]);
  return { verweis: m[0] + ']]', zielPfad, zielVorhanden: fs.existsSync(zielPfad) };
}

test.describe('Fehler Nr. 11: Bild verschieben zieht den Wiki-Verweis mit Ordner-Anteil nach', () => {
  test('Fall a: nach move des Bildes nach ziel/ zeigt der Wiki-Verweis auf ![[ziel/a.png]]', async () => {
    test.setTimeout(150000);
    const wurzel = baueBereich();
    const notiz = path.join(wurzel, 'Notiz.md');
    const bildAlt = path.join(wurzel, 'bilder', 'a.png');
    const bildNeu = path.join(wurzel, 'ziel', 'a.png');
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      const textVorher = fs.readFileSync(notiz, 'utf8');
      const vorher = wikiZiel(textVorher, wurzel);
      expect(vorher.zielVorhanden).toBe(true);

      await starte(app, page, path.join(wurzel, 'Workflows', 'Bild-Probe.md'));
      await expect
        .poll(
          () => (laufStand(path.join(wurzel, 'Workflows', 'Bild-Probe.mdd')) || {}).lastRun || null,
          { timeout: 30000 },
        )
        .toMatchObject({ status: 'ok' });
      // Der Nachzug läuft innerhalb des Schritts (`runCascade` wartet auf
      // `applyLinkUpdatesForRename`); mit dem Lauf-Stand «ok» steht er auf der
      // Platte.
      const textNachher = fs.readFileSync(notiz, 'utf8');
      const nachher = wikiZiel(textNachher, wurzel);
      console.log(
        'BELEG Nr. 11, Fall a:',
        JSON.stringify({
          weg: 'Workflow move "bilder/a.png" "ziel"',
          bildAltVorhanden: fs.existsSync(bildAlt),
          bildNeuVorhanden: fs.existsSync(bildNeu),
          textVorher,
          textNachher,
          wikiVerweisVorher: vorher.verweis,
          wikiVerweisNachher: nachher.verweis,
          wikiZielNachher: nachher.zielPfad,
          wikiZielVorhanden: nachher.zielVorhanden,
          markdownVerweisNachgezogen: textNachher.includes('![Bild](ziel/a.png)'),
        }),
      );

      // Das Bild ist gewandert.
      expect(fs.existsSync(bildNeu)).toBe(true);
      expect(fs.existsSync(bildAlt)).toBe(false);
      // Gegenprobe: Der Markdown-Verweis im selben Dokument ist wie bisher
      // nachgezogen.
      expect(textNachher).toContain('![Bild](ziel/a.png)');
      // Soll: Der Wiki-Verweis zeigt auf den neuen Ort, relativ zum Ordner des
      // Dokuments, und dort liegt das Bild.
      expect(nachher.verweis).toBe('![[ziel/a.png]]');
      expect(nachher.zielPfad).toBe(bildNeu);
      expect(nachher.zielVorhanden).toBe(true);
      expect(textNachher).not.toContain('bilder/a.png');
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});
