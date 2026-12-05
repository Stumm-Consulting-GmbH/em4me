// 4T-002870 (Epic 3E-000451, Story 4S-001262): Klärung V7, zwei Workflow-Läufe
// derselben Instanz auf dieselbe Datei und die Versions-Historie (Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 6).
//
// **Reale Konstellation.** Jeder Lauf gehört einem Fenster, höchstens einer je
// Fenster (`laufName` in src/renderer/modules/workflows/workflow-start.js); ein
// Bereich kann mehrere Fenster haben («Neues Fenster» bleibt in der App des
// Absenders, `window:openNew` in src/main/ipc/windows.js). Zwei Läufe aus zwei
// Fenstern kommen deshalb als zwei getrennte Aufrufe des Kanals `workflow:step`
// im Hauptprozess an. Genau dort steigt diese Prüfung ein (Auflage 1 der
// Steuerung, Plan-Punkt 1a): die echte Kanal-Gruppe aus
// src/main/ipc/workflows.js, angemeldet über die Handler-Tabelle ohne Fenster
// wie in test/unit/workflow-ipc.test.js, zwei Absender desselben Bereichs, kein
// Fenster hält einen ungespeicherten Stand. Zwischen dem Kanal und dem
// Schreibweg W4 (`schreibeBearbeitung` in
// src/main/workflows/workflow-platten-schreibweg.js) stand bis 4T-002873 keine
// Reihe; seither legt der Schreibweg den ganzen Ablauf in die Reihe je Datei.
//
// **Steuerung der Reihenfolge ohne Modul-Attrappe** über die beiden Nähte des
// Schreibwegs, die als Abhängigkeiten hereinkommen: `resolveHistoryFor` (nach
// dem Lesen, vor dem Schreiben) und `recordMddOnSave` (nach dem Schreiben, der
// Historien-Eintrag). Beide umhüllen die echte Historie `createMddHistory`
// (Vorbild test/unit/area-replace.test.js).
//   (i)  Beide Läufe lesen, bevor einer schreibt.
//   (ii) B liest nach dem Schreiben von A, aber vor dem Historien-Eintrag von A.
//
// **Bis 4T-002873 standen die Aussagen zu (i) unter `it.fails`.** Damals ging
// die Zeile des zuerst schreibenden Laufs verloren, und die Historie zeigte
// ihren Verlust als Paket «extern», das sie entfernt. 4T-002873 (2026-11-27)
// hat den Schreibweg an die Reihe angeschlossen, `.fails` entfernt und die
// Fälle «Befund des heutigen Stands» umgekehrt: Sie halten jetzt fest, dass der
// zweite Lauf in der Reihe wartet.
//
// **Auflage 2 der Steuerung (Plan-Punkt 3a):** Eine Prüfung unter `.fails` ist
// auch grün, wenn sie aus einem fremden Grund scheitert. Deshalb hält je
// Reihenfolge ein gewöhnlicher Fall die Vorbereitung fest.
//
// **Auch nach dem Anschluss an die Reihe lauffähig.** Ein Lauf, der in der
// Reihe wartet, erreicht seine Naht nicht. Die Prüfung wartet deshalb auf den
// zweiten Lauf nur bis zu einer kurzen Frist (Muster
// test/unit/workflow-gegen-datenbank-verlust.test.js) und gibt den ersten erst
// danach frei. Welcher Lauf zuerst an der Naht ankommt, liest sie ab, statt es
// vorauszusetzen. Der in (ii) nachträglich gestartete Lauf wird mit
// `AsyncResource.bind` im äußeren Kontext der Prüfung gestartet, damit er nicht
// den Platz des unterbrochenen Laufs erbt.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AsyncResource } from 'node:async_hooks';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { registerWorkflowsIpc } = require('../../src/main/ipc/workflows.js');
const { createMddHistory } = require('../../src/main/documents/mdd-history.js');
const mddStore = require('../../src/main/documents/mdd-store.js');
const selbstSchreib = require('../../src/main/documents/self-write.js');
const subpages = require('../../src/shared/subpages.js');

// --- Aufbau ------------------------------------------------------------------------------

let tmpDirs = [];

afterEach(() => {
  selbstSchreib._laufLeeren();
  selbstSchreib._leeren();
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

// Wie lange die Prüfung höchstens darauf wartet, dass der zweite Lauf seine
// Naht erreicht.
const FRIST_MS = 300;

const AUSGANG = ['# Notizen', '', 'Ausgangs-Zeile.', ''].join('\n');
const ZEILE = { A: '- Zeile von Lauf A', B: '- Zeile von Lauf B' };

const lies = (pfad) => fs.readFileSync(pfad, 'utf8');
const frist = (ms) => new Promise((fertig) => setTimeout(() => fertig(false), ms));

function signal() {
  let fertig;
  const versprechen = new Promise((r) => {
    fertig = r;
  });
  return { versprechen, fertig };
}

// Ein Absender-Fenster, wie es `senderWindow` liefert; `isDestroyed` und
// `webContents` braucht die Defekt-Meldung der Historie.
function fenster(name, id) {
  return { name, id, isDestroyed: () => false, webContents: { id, send: () => {} } };
}

/**
 * Die echte Kanal-Gruppe der Workflows mit zwei Fenstern A und B desselben
 * Bereichs (Abhängigkeiten wie `welt` in test/unit/workflow-ipc.test.js) und
 * der echten Historie. `naht` nimmt die Haken der Prüfung auf.
 *
 * @param {{historieAn: boolean}} optionen Historisierung (App-Ebene).
 * @returns {object} Wurzel, Ziel-Datei, Haken und Aufruf je Fenster.
 */
function welt({ historieAn }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wf-zwei-laeufe-'));
  tmpDirs.push(root);
  const ziel = path.join(root, 'Notizen.md');
  fs.writeFileSync(ziel, AUSGANG, 'utf8');

  const store = {
    get: (schluessel, vorgabe) => (schluessel === 'historyEnabled' ? historieAn : vorgabe),
  };
  const historie = createMddHistory({
    getStore: () => store,
    areaOfWindow: () => ({ rootPath: root }),
    readAreaHistoryDefault: async () => undefined,
  });

  const naht = { vorSchreiben: null, vorHistorie: null };
  const eintraege = [];
  const fensterJeKennung = new Map([
    [1, fenster('A', 1)],
    [2, fenster('B', 2)],
  ]);
  const kanaele = new Map();
  registerWorkflowsIpc((kanal, fn) => kanaele.set(kanal, fn), {
    senderWindow: (event) => fensterJeKennung.get(event.sender.id) || null,
    areaOfWindow: () => ({ rootPath: root, name: 'B' }),
    windows: new Map(),
    // Kein Fenster hält einen ungespeicherten Stand: Beide Läufe nehmen den
    // Weg auf die Platte (`pufferBesitzer` in src/main/ipc/puffer-fenster.js).
    backlinks: { bufferTextFor: () => null, bufferOwnerFor: () => null },
    subpages,
    isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
    renameSingleFile: async () => ({ ok: true }),
    sendBookStateForDirs: async () => {},
    renamesFromPairs: (paare) => paare,
    applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
    broadcast: () => {},
    resolveHistoryFor: async (owner, abs, inhalt) => {
      if (naht.vorSchreiben) await naht.vorSchreiben(owner.name);
      return historie.resolveHistoryFor(owner, abs, inhalt);
    },
    readPreviousTextFor: historie.readPreviousTextFor,
    recordMddOnSave: async (owner, abs, vorher, nachher) => {
      if (naht.vorHistorie) await naht.vorHistorie(owner.name);
      eintraege.push({ lauf: owner.name, vorher, nachher });
      return historie.recordMddOnSave(owner, abs, vorher, nachher);
    },
    mddSuspendedPaths: historie.mddSuspendedPaths,
    mddKeyOf: historie.mddKeyOf,
    notifyMddDefect: historie.notifyMddDefect,
  });

  const workflowPath = path.join(root, 'Workflows', 'Ablauf.md');
  // Ein Schritt `append "Notizen.md" from-template …`, gefüllt wie aus `prepareRun`.
  const schritt = (name) => ({
    line: 3,
    blockLine: 1,
    keyword: 'append',
    args: ['Notizen.md'],
    source: { kind: 'template', path: 'Vorlage.md', text: ZEILE[name] },
    position: null,
  });
  const rufe = (name) =>
    kanaele.get('workflow:step')(
      { sender: { id: name === 'A' ? 1 : 2 } },
      { workflowPath, step: schritt(name) },
    );
  return { root, ziel, naht, eintraege, rufe, historie };
}

// Die Pakete der Begleitdatei, je mit dem rekonstruierten Stand davor und danach.
function historieDerDatei(w) {
  const roh = lies(w.historie.mddPathFor(w.ziel));
  const geparst = mddStore.parseContainer(roh);
  expect(geparst.ok, geparst.error).toBe(true);
  const h = geparst.container.history;
  const pakete = h.packets.map((paket, i) => {
    const vorher = mddStore.reconstructRevision(h, i - 1);
    const nachher = mddStore.reconstructRevision(h, i);
    const zeilenNachher = new Set(nachher.split('\n'));
    return {
      trigger: paket.trigger,
      herkunft: paket.benutzer !== undefined || paket.rechner !== undefined,
      vorher,
      nachher,
      entfernt: vorher.split('\n').filter((z) => z !== '' && !zeilenNachher.has(z)),
    };
  });
  const juengster = mddStore.reconstructRevision(h, h.packets.length - 1);
  return { pakete, juengster };
}

/**
 * Reihenfolge (i): Beide Läufe werden gleichzeitig gestartet. Wer zuerst an
 * der Naht `resolveHistoryFor` ankommt, hat gelesen und wartet; der andere
 * bekommt eine Frist, um ebenfalls dort anzukommen. Dann schreibt der erste zu
 * Ende, danach der zweite.
 *
 * @param {{historieAn: boolean}} optionen
 * @returns {Promise<object>} Ergebnisse, Beobachtungen und Datei-Inhalt.
 */
async function fuehreGleichzeitigVor({ historieAn }) {
  const w = welt({ historieAn });
  const angekommen = { A: signal(), B: signal() };
  const tor = { A: signal(), B: signal() };
  const naehte = { A: 0, B: 0 };
  w.naht.vorSchreiben = async (name) => {
    naehte[name] += 1;
    angekommen[name].fertig(true);
    await tor[name].versprechen;
  };

  const laeufe = { A: w.rufe('A'), B: w.rufe('B') };
  const erster = await Promise.race([
    angekommen.A.versprechen.then(() => 'A'),
    angekommen.B.versprechen.then(() => 'B'),
  ]);
  const zweiter = erster === 'A' ? 'B' : 'A';
  // Heute kommt der zweite Lauf innerhalb der Frist an, hat also gelesen,
  // bevor der erste schreibt. Nach dem Anschluss an die Reihe wartet er dort.
  const zweiterLasVorher = await Promise.race([angekommen[zweiter].versprechen, frist(FRIST_MS)]);

  tor[erster].fertig();
  const ergebnisErster = await laeufe[erster];
  tor[zweiter].fertig();
  const ergebnisZweiter = await laeufe[zweiter];
  return {
    w,
    erster,
    zweiter,
    zweiterLasVorher,
    naehte,
    ergebnis: { [erster]: ergebnisErster, [zweiter]: ergebnisZweiter },
    inhalt: lies(w.ziel),
  };
}

/**
 * Reihenfolge (ii): A schreibt und wird vor seinem Historien-Eintrag
 * angehalten. Dann startet B, liest den Stand mit der Zeile von A und erhält
 * eine Frist, um seine Naht vor dem Schreiben zu erreichen. Danach trägt A in
 * die Historie ein, und B schreibt zu Ende.
 *
 * @returns {Promise<object>} Ergebnisse, Beobachtungen und Datei-Inhalt.
 */
async function fuehreLesenVorHistorieVor() {
  const w = welt({ historieAn: true });
  const aVorHistorie = signal();
  const torHistorieA = signal();
  const bVorSchreiben = signal();
  const torB = signal();
  w.naht.vorHistorie = async (name) => {
    if (name !== 'A') return;
    aVorHistorie.fertig(true);
    await torHistorieA.versprechen;
  };
  w.naht.vorSchreiben = async (name) => {
    if (name !== 'B') return;
    bVorSchreiben.fertig(true);
    await torB.versprechen;
  };
  // Im äußeren Kontext gebunden, nicht in dem des angehaltenen Laufs A.
  const starteB = AsyncResource.bind(() => w.rufe('B'));

  const laufA = w.rufe('A');
  await aVorHistorie.versprechen;
  const inhaltNachA = lies(w.ziel);
  const laufB = starteB();
  // Heute erreicht B seine Naht, während A noch vor dem Historien-Eintrag
  // steht. Nach dem Anschluss an die Reihe wartet B, bis A fertig ist.
  const bLasVorHistorieVonA = await Promise.race([bVorSchreiben.versprechen, frist(FRIST_MS)]);

  torHistorieA.fertig();
  const ergebnisA = await laufA;
  torB.fertig();
  const ergebnisB = await laufB;
  return {
    w,
    inhaltNachA,
    bLasVorHistorieVonA,
    ergebnis: { A: ergebnisA, B: ergebnisB },
    inhalt: lies(w.ziel),
  };
}

const bearbeitet = (w) => ({
  ok: true,
  line: 3,
  keyword: 'append',
  effect: { kind: 'edited', paths: [w.ziel], via: 'disk' },
});

// --- Frage 1: Verlust in der Datei ---------------------------------------------------------

describe('V7, Frage 1: zwei Workflow-Läufe aus zwei Fenstern auf dieselbe Datei (4T-002870, AK1)', () => {
  it('Vorbereitung: Datei steht, beide Schritte laufen über workflow:step ohne Fehler, jeder Lauf passiert seine Naht genau einmal', async () => {
    const v = await fuehreGleichzeitigVor({ historieAn: false });

    expect(fs.existsSync(v.w.ziel)).toBe(true);
    expect(v.ergebnis.A).toEqual(bearbeitet(v.w));
    expect(v.ergebnis.B).toEqual(bearbeitet(v.w));
    expect(v.naehte).toEqual({ A: 1, B: 1 });
    // Die Zeile des zuletzt schreibenden Laufs ist in jedem Fall da.
    expect(v.inhalt).toContain(ZEILE[v.zweiter]);
    expect(v.inhalt).toContain('Ausgangs-Zeile.');
  });

  it('Reihe: der zweite Lauf wartet, bis der erste geschrieben hat, und die Zeile des ersten bleibt', async () => {
    // Bis 4T-002873 las der zweite Lauf, bevor der erste schrieb, und die Zeile
    // des ersten fehlte danach (Kopf-Kommentar).
    const v = await fuehreGleichzeitigVor({ historieAn: false });

    expect(v.zweiterLasVorher).toBe(false);
    expect(v.inhalt).toContain(ZEILE[v.erster]);
  });

  // 4T-002873: Bis dahin unter `it.fails` (Kopf-Kommentar).
  it('nach beiden Läufen stehen beide Zeilen in der Datei', async () => {
    const v = await fuehreGleichzeitigVor({ historieAn: false });

    expect(v.inhalt).toContain(ZEILE[v.zweiter]);
    expect(v.inhalt).toContain(ZEILE[v.erster]);
  });
});

// --- Frage 2: Versions-Historie ------------------------------------------------------------

describe('V7, Frage 2: die Versions-Historie bei zwei Läufen auf dieselbe Datei (4T-002870, AK2)', () => {
  it('Vorbereitung (i): beide Schritte ohne Fehler, beide Läufe tragen in die Historie ein, die Begleitdatei ist lesbar', async () => {
    const v = await fuehreGleichzeitigVor({ historieAn: true });

    expect(v.ergebnis.A).toEqual(bearbeitet(v.w));
    expect(v.ergebnis.B).toEqual(bearbeitet(v.w));
    expect(v.w.eintraege.map((e) => e.lauf).sort()).toEqual(['A', 'B']);
    const { pakete } = historieDerDatei(v.w);
    expect(pakete.length).toBeGreaterThan(0);
  });

  it('Reihe (i): der zweite Lauf trägt den Stand samt der Zeile des ersten als Vor-Stand ein', async () => {
    // Bis 4T-002873 trug der zweite Lauf den Stand ohne die Zeile des ersten
    // ein, und die Historie zeigte deren Verlust als Paket «extern».
    const v = await fuehreGleichzeitigVor({ historieAn: true });

    expect(v.w.eintraege.map((e) => e.lauf)).toEqual([v.erster, v.zweiter]);
    const eintragZweiter = v.w.eintraege.find((e) => e.lauf === v.zweiter);
    expect(eintragZweiter.vorher).toContain(ZEILE[v.erster]);
  });

  // 4T-002873: Bis dahin unter `it.fails` (Kopf-Kommentar).
  it('Reihenfolge (i): die Historie zeigt kein Paket «extern» und keine entfernte Zeile, ihr jüngster Stand trägt beide Zeilen', async () => {
    const v = await fuehreGleichzeitigVor({ historieAn: true });
    const { pakete, juengster } = historieDerDatei(v.w);

    expect(pakete.filter((p) => p.trigger === 'external')).toEqual([]);
    expect(pakete.flatMap((p) => p.entfernt)).toEqual([]);
    expect(juengster).toBe(v.inhalt);
    expect(juengster).toContain(ZEILE.A);
    expect(juengster).toContain(ZEILE.B);
  });

  it('Reihenfolge (ii): B liest nach dem Schreiben von A, vor dessen Historien-Eintrag; Datei und Historie bleiben richtig', async () => {
    const v = await fuehreLesenVorHistorieVor();

    // Vorbereitung: A hatte geschrieben, als er angehalten wurde.
    expect(v.inhaltNachA).toContain(ZEILE.A);
    expect(v.ergebnis.A).toEqual(bearbeitet(v.w));
    expect(v.ergebnis.B).toEqual(bearbeitet(v.w));
    // Die Historie wird in der Reihenfolge des Schreibens eingetragen, B mit
    // dem Stand samt der Zeile von A als Vor-Stand.
    expect(v.w.eintraege.map((e) => e.lauf)).toEqual(['A', 'B']);
    expect(v.w.eintraege[1].vorher).toContain(ZEILE.A);

    // Datei: beide Zeilen.
    expect(v.inhalt).toContain(ZEILE.A);
    expect(v.inhalt).toContain(ZEILE.B);
    // Historie: kein Paket «extern», keine entfernte Zeile, jüngster Stand
    // gleich der Datei. Beide Schreibvorgänge haben dieselbe Herkunft und
    // landen im selben Paket; das ist das gewollte Zusammenfassen gleicher
    // Herkunft (`recordSave` in src/main/documents/mdd-store.js), kein Befund V7.
    const { pakete, juengster } = historieDerDatei(v.w);
    expect(pakete.map((p) => p.trigger)).toEqual(['edit']);
    expect(pakete[0]).toMatchObject({ herkunft: true, entfernt: [] });
    expect(juengster).toBe(v.inhalt);
  });

  it('Reihe (ii): B erreicht seine Naht erst, wenn A auch seinen Historien-Eintrag geschrieben hat', async () => {
    // Bis 4T-002873 erreichte B seine Naht, während A noch vor seinem
    // Historien-Eintrag stand. Seither liegt der Historien-Eintrag im Platz der
    // Reihe (Plan-Punkt 4 von 4T-002873), und B wartet, bis A fertig ist.
    const v = await fuehreLesenVorHistorieVor();

    expect(v.bLasVorHistorieVonA).toBe(false);
  });
});
