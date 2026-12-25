// 4T-003185 (Epic 3E-000492): E2E-Funktions-Suite — ein Folge-Schritt eines
// Workflows liest den Stand, den der Schritt davor geschrieben hat, auch wenn
// das Ziel-Dokument unverändert im Fenster geöffnet ist (AK3 des Tasks).
//
// **Der Wettlauf, den die Datei prüft.** Ein geöffnetes Dokument meldet seinen
// Stand an den Hauptprozess. Schreibt ein Workflow mehrfach in eine
// unverändert offene Datei, hinkt diese Meldung der Platte nach, bis die
// Datei-Beobachtung den Reiter nachgeladen hat. Ein Folge-Schritt, der den
// gemeldeten statt des geschriebenen Stands liest, findet eine eben angehängte
// Aufgabe nicht (`taskNotFound`) oder überschreibt frühere Schritte.
//
//   WF-WETTLAUF-01  (AK3) Zehn Läufe nacheinander, je Lauf zwanzig Wechsel aus
//                   `append` und `complete-task` auf ein unverändert offenes
//                   Ziel: kein gescheiterter Schritt, kein Dialog, zwanzig
//                   erledigte und null offene Aufgaben, kein ungespeicherter
//                   Reiter.
//
// **Warum es diesen Fall geben muss, obwohl die Unit-Fälle grün sind.** Die
// Unit-Fälle in `test/unit/puffer-zwei-fenster-workflow.test.js` stellen die
// Reihenfolge von Meldung, Schreiben und Lesen fest ein. Ob sie im Programm
// eintritt, hängt an Editor, Prozess-Brücke und Datei-Beobachtung zusammen;
// erst hier läuft die Kette am Stück und oft genug, um einen seltenen Treffer
// zu zeigen.
//
// **Zwei Grenzen.** Erstens ist das Ziel-Dokument während des Laufs nicht der
// aktive Reiter: Gestartet wird über die Kopfzeile des Workflow-Dokuments, das
// dafür in derselben Spalte vorn liegt. Ein Lauf auf das gerade sichtbare
// Dokument ist hier nicht geprüft. Zweitens ist `reiterFolgt` (zeigt der Reiter
// nach dem Lauf den letzten Schritt?) nur ein Messwert und geht nicht in das
// Urteil ein. Weil ein Wettlauf selten treffen kann, beweist ein grüner Lauf
// zudem nicht, dass es ihn nicht gibt.
//
// **Messwerte.** Jede Wiederholung schreibt eine Zeile
// `MESSUNG wf-wettlauf <Nummer> <JSON>` in die Ausgabe. Eine gescheiterte
// Wiederholung bricht die Schleife nicht ab; geurteilt wird am Ende über alle.
// Der Ablauf-Kern beendet einen Lauf beim ersten Fehlschlag, je Lauf gibt es
// also höchstens einen gescheiterten Schritt.
//
// **Material.** Der Fall legt seinen Bereich selbst an (Muster
// workflow-schreibziel.spec.js): einen Workflow-Ordner in den Einstellungen des
// Bereichs und je Wiederholung ein eigenes Ziel und einen eigenen Workflow.
//
// **Sprachfrei geprüft:** Lauf-Stand in der Begleitdatei, Inhalt der
// Ziel-Datei, Zahl der Dialoge und Ungespeichert-Marke der Reiter.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { launchApp, closeApp, oeffneDokumentImFenster } = require('../helpers/app');
const { hauptSenden, hauptLesen } = require('../helpers/haupt-zugriff');
const { SEL } = require('../helpers/selectors');

const PANE = '.pane-group[data-pane="0"]';
const WIEDERHOLUNGEN = 10;
const WECHSEL = 20;
const SCHRITTE = WECHSEL * 2;
// Obergrenze eines Laufs; zehn ausgeschöpfte Grenzen bleiben unter FALL_GRENZE_MS.
const LAUF_GRENZE_MS = 40_000;
const FALL_GRENZE_MS = 600_000;

const zweistellig = (n) => String(n).padStart(2, '0');
const NUMMERN = Array.from({ length: WECHSEL }, (_, i) => zweistellig(i + 1));

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* Aufräumen darf den Lauf nicht kippen */
  }
}

// Zwanzig Wechsel: eine offene Aufgabe aus ihrem eigenen Abschnitt anhängen,
// danach genau diese abhaken.
function workflowText(nummer) {
  const ziel = `Notizen/Ziel-${nummer}.md`;
  return [
    '---',
    'workflow: true',
    `name: Wettlauf-${nummer}`,
    '---',
    '',
    '```workflow',
    ...NUMMERN.flatMap((nn) => [
      `append "${ziel}" from-section "Abschnitt ${nn}"`,
      `complete-task "${ziel}" "Aufgabe ${nn}"`,
    ]),
    '```',
    '',
    ...NUMMERN.flatMap((nn) => [`## Abschnitt ${nn}`, '', `- [ ] Aufgabe ${nn}`, '']),
  ].join('\n');
}

function baueBereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wf-wettlauf-'));
  fs.writeFileSync(
    path.join(wurzel, 'Area_Settings.mdda'),
    JSON.stringify({ schemaVersion: 1, settings: { workflows: { folder: 'Workflows' } } }),
    'utf8',
  );
  fs.mkdirSync(path.join(wurzel, 'Workflows'));
  fs.mkdirSync(path.join(wurzel, 'Notizen'));
  for (let i = 1; i <= WIEDERHOLUNGEN; i++) {
    const nummer = zweistellig(i);
    fs.writeFileSync(workflowPfad(wurzel, nummer), workflowText(nummer), 'utf8');
    fs.writeFileSync(
      zielPfad(wurzel, nummer),
      `# Dokument ${nummer}\n\nErster Absatz.\n\n`,
      'utf8',
    );
  }
  return wurzel;
}

function zielPfad(wurzel, nummer) {
  return path.join(wurzel, 'Notizen', `Ziel-${nummer}.md`);
}

function workflowPfad(wurzel, nummer) {
  return path.join(wurzel, 'Workflows', `Wettlauf-${nummer}.md`);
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

// Die Dialoge des Hauptprozesses («Datei inzwischen geändert» und jeder andere
// über `showMessageBox`) mitzählen und mit dem zweiten Knopf beantworten, beim
// Konflikt «eigene Version behalten». So hängt kein Lauf an einem Fenster des
// Betriebssystems.
async function zaehleDialoge(app) {
  await hauptSenden(app, ({ dialog }) => {
    globalThis.__wettlaufDialoge = [];
    dialog.showMessageBox = async (fenster, optionen) => {
      const o = optionen || fenster || {};
      globalThis.__wettlaufDialoge.push(String(o.message || ''));
      return { response: 1 };
    };
  });
}

function dialoge(app) {
  return hauptLesen(app, () => globalThis.__wettlaufDialoge || []);
}

// Das Ziel-Dokument öffnen und in der Quelltext-Ansicht zeigen: Sein Editor
// bekommt dabei das Dokument, und das Fenster meldet den Stand (unverändert).
async function oeffneZiel(app, page, wurzel, nummer) {
  await oeffneDokumentImFenster(app, page, zielPfad(wurzel, nummer));
  await page.locator(SEL.viewBtn('source')).click();
  await expect(page.locator(SEL.editorContent0)).toContainText(`Dokument ${nummer}`);
  await expect(page.locator(SEL.dirtyTab0).filter({ hasText: `Ziel-${nummer}` })).toHaveCount(0);
}

// Den Workflow öffnen und über den Knopf seiner Kopfzeile starten. Das
// Ziel-Dokument bleibt dabei als nicht aktiver Reiter derselben Spalte offen.
async function starteWorkflow(app, page, wurzel, nummer) {
  await oeffneDokumentImFenster(app, page, workflowPfad(wurzel, nummer));
  await page.locator(SEL.viewBtn('live')).click();
  const kopfzeile = page.locator(`${PANE} .pane-source .cm-wf-kopf`);
  await expect(kopfzeile).toHaveCount(1);
  await expect(kopfzeile.locator('.cm-wf-pruefung-ok')).toHaveCount(1);
  const beginn = Date.now();
  await kopfzeile.locator('.cm-wf-starten').click();
  return beginn;
}

// Der Lauf-Stand aus der Begleitdatei des Workflows; sie entsteht erst mit dem
// Ende des Laufs. Fehlt sie oder wird sie gerade geschrieben, gilt der Lauf als
// noch nicht beendet.
function letzterLauf(wurzel, nummer) {
  try {
    const datei = path.join(wurzel, 'Workflows', `Wettlauf-${nummer}.mdd`);
    const { workflow } = JSON.parse(fs.readFileSync(datei, 'utf8'));
    return (workflow && workflow.lastRun) || null;
  } catch {
    return null;
  }
}

async function warteAufLaufEnde(wurzel, nummer) {
  await expect
    .poll(() => letzterLauf(wurzel, nummer) !== null, {
      message: `Lauf ${nummer} endet`,
      timeout: LAUF_GRENZE_MS,
      intervals: [100],
    })
    .toBe(true);
  return letzterLauf(wurzel, nummer);
}

// Der gescheiterte Schritt mit Code und seiner Befehls-Zeile; `line` zählt die
// Zeilen des Workflow-Dokuments ab 1.
function gescheiterteSchritte(lauf, nummer) {
  if (lauf.status === 'ok') return [];
  const befehl = workflowText(nummer).split('\n')[lauf.line - 1] || '';
  return [{ status: lauf.status, code: lauf.code || null, zeile: lauf.line || null, befehl }];
}

// Hinter dem Text einer erledigten Aufgabe darf ein Erledigt-Datum stehen.
function zaehleAufgaben(wurzel, nummer) {
  const text = fs.readFileSync(zielPfad(wurzel, nummer), 'utf8');
  return {
    erledigt: (text.match(/^- \[x\] Aufgabe \d\d/gm) || []).length,
    offen: (text.match(/^- \[ \] Aufgabe \d\d/gm) || []).length,
  };
}

// Das Ziel wieder zeigen und warten, bis der Reiter den letzten Schritt zeigt:
// Dann ist das Nachladen durch, und ein Dialog oder eine Ungespeichert-Marke
// daraus wäre da. Bleibt der Stand aus, ist das ein Messwert und kein Abbruch.
// UNBELEGT: dass der Editor alle rund 25 Zeilen des Ziels im Dokumentbaum hält;
// `reiterFolgt` geht deshalb nur in die Messwerte und nie in das Urteil ein.
async function reiterFolgt(page, nummer) {
  await page
    .locator(SEL.tabs0)
    .filter({ hasText: `Ziel-${nummer}` })
    .click();
  await expect(page.locator(SEL.activeTab0)).toContainText(`Ziel-${nummer}`);
  await page.locator(SEL.viewBtn('source')).click();
  try {
    await expect(page.locator(SEL.editorContent0)).toContainText(`[x] Aufgabe ${NUMMERN.at(-1)}`);
    return true;
  } catch {
    return false;
  }
}

async function messeWiederholung(app, page, wurzel, nummer) {
  const werte = { schritte: SCHRITTE };
  const dialogeVorher = (await dialoge(app)).length;
  try {
    await oeffneZiel(app, page, wurzel, nummer);
    const beginn = await starteWorkflow(app, page, wurzel, nummer);
    const lauf = await warteAufLaufEnde(wurzel, nummer);
    werte.dauerMs = Date.now() - beginn;
    werte.status = lauf.status;
    werte.gescheitert = gescheiterteSchritte(lauf, nummer);
    werte.reiterFolgt = await reiterFolgt(page, nummer);
  } catch (fehler) {
    werte.abbruch = String((fehler && fehler.message) || fehler).slice(0, 400);
  }
  // Auch nach einem Abbruch erhoben: Der Endstand ist dann der Befund.
  try {
    const neueDialoge = (await dialoge(app)).slice(dialogeVorher);
    werte.dialoge = neueDialoge.length;
    if (neueDialoge.length > 0) werte.dialogTexte = neueDialoge;
    Object.assign(werte, zaehleAufgaben(wurzel, nummer));
    werte.ungespeichert = await page.locator(SEL.dirtyTab0).allTextContents();
  } catch (fehler) {
    werte.erhebung = String((fehler && fehler.message) || fehler).slice(0, 400);
  }
  return werte;
}

function istSauber(werte) {
  return (
    !werte.abbruch &&
    !werte.erhebung &&
    werte.status === 'ok' &&
    werte.gescheitert.length === 0 &&
    werte.dialoge === 0 &&
    werte.erledigt === WECHSEL &&
    werte.offen === 0 &&
    werte.ungespeichert.length === 0
  );
}

test.describe('WF-WETTLAUF: Folge-Schritte auf ein unverändert offenes Ziel (4T-003185)', () => {
  test('WF-WETTLAUF-01: zehn Läufe mit je zwanzig Wechseln aus Anhängen und Abhaken', async () => {
    test.setTimeout(FALL_GRENZE_MS);
    const wurzel = baueBereich();
    const { app, page, userData } = await launchApp();
    try {
      await bindeBereich(page, wurzel);
      await zaehleDialoge(app);
      const befunde = [];
      for (let i = 1; i <= WIEDERHOLUNGEN; i++) {
        const nummer = zweistellig(i);
        const werte = await messeWiederholung(app, page, wurzel, nummer);
        console.log('MESSUNG wf-wettlauf ' + nummer + ' ' + JSON.stringify(werte));
        if (!istSauber(werte)) befunde.push({ nummer, ...werte });
      }
      expect(
        befunde,
        `${befunde.length} von ${WIEDERHOLUNGEN} Wiederholungen mit Befund:\n` +
          befunde.map((b) => JSON.stringify(b)).join('\n'),
      ).toEqual([]);
    } finally {
      await closeApp(app, userData, { force: true });
      removeDir(wurzel);
    }
  });
});
