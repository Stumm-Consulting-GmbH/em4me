// @vitest-environment jsdom
// 4T-002348 (Epic 3E-000184): Die Fenster-Seite der Workflow-Ausführung —
// Bearbeitung des eigenen Puffers (aktives und nicht aktives Dokument), der
// Empfänger für Aufträge des Hauptprozesses samt Antwort, `open` und `close`.
//
// Bestands-Lesungen: Muster und Editor-Vertrag aus
// `task-query-actions.test.js` (schmaler Editor mit `state.doc` und `dispatch`);
// `api-stub.js` stellt window.api vor dem Import bereit. Die Reiter-Wege
// `openInPane` und `closeTab` (src/renderer/modules/tabs/tabs.js) sind ersetzt,
// damit gezählt werden kann, was die Fenster-Handgriffe auslösen; die
// Speicher-Rückfrage selbst ist Bestand von `closeTab` (Entscheidung E6 vom
// 2026-10-23: «Abbrechen» beendet den Lauf mit `closeCanceled`).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import './api-stub.js';

const geoeffnet = [];
const geschlossen = [];
const overlays = [];
let schliessenErlaubt = true;
// 4T-002424: Die Attrappe entfernt den Reiter auf Wunsch, wie closeTab es tut.
let closeTabEntfernt = false;
let auftragsEmpfaenger = null;
const antworten = [];
window.api.onWorkflowBufferEdit = (fn) => {
  auftragsEmpfaenger = fn;
};
window.api.workflowBufferEditDone = async (antwort) => {
  antworten.push(antwort);
  return { ok: true };
};
// 4T-002812: das Merkmal «ungespeichert» getrennt mitgeschrieben, damit die
// bestehenden Erwartungen an overlays unverändert bleiben.
const merkmale = [];
window.api.setIndexOverlay = async (p, c, u) => {
  overlays.push({ p, c });
  merkmale.push({ p, u });
};

vi.mock('../../../src/renderer/modules/tabs/tabs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  openInPane: async (paneIdx, paths) => {
    geoeffnet.push({ paneIdx, paths });
    return paneIdx;
  },
  closeTab: async (paneIdx, tabIdx) => {
    geschlossen.push({ paneIdx, tabIdx });
    if (schliessenErlaubt && closeTabEntfernt) {
      const { state: st } = await import('../../../src/renderer/modules/app/app-state.js');
      st.panes[paneIdx].tabs.splice(tabIdx, 1);
    }
    return schliessenErlaubt;
  },
}));
vi.mock('../../../src/renderer/modules/views/views.js', async (importOriginal) => ({
  ...(await importOriginal()),
  scheduleAutoSave: () => {},
  showStatusbarHint: () => {},
}));
vi.mock('../../../src/renderer/modules/editor/editor.js', async (importOriginal) => ({
  ...(await importOriginal()),
  updateWindowTitle: () => {},
}));
// 4T-002545: der Bestätigungs-Dialog als mitschreibende Attrappe.
const dialoge = [];
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  showLinkPreviewDialog: async (opts) => {
    dialoge.push(opts);
    return true;
  },
}));
// 4T-002548: die Masken-Seite als mitschreibende Attrappe; ihr Öffnen samt
// Rückfrage bei ungespeicherter Bearbeitung prüft ihre eigene Prüfdatei.
// Seit 4T-002548 öffnet der Schritt über `oeffneMaskeImLauf` und wartet auf die
// Antwort der Rückfrage; die Attrappe gibt sie vor (`maskenAntwort`).
const masken = [];
let maskenAntwort = 'geoeffnet';
vi.mock('../../../src/renderer/modules/database/masken-seite.js', async (importOriginal) => ({
  ...(await importOriginal()),
  oeffneMaskeImLauf: async (tabellenPfad, kennung, optionen) => {
    masken.push({ tabellenPfad, kennung, optionen });
    return maskenAntwort;
  },
}));
vi.mock('../../../src/renderer/modules/views/tabbar.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderTabbar: () => {},
}));
// 4T-002812 (Zweitblick des Epics 3E-000444, Runde 2, Befund 1): Nachladen und
// Speichern als mitschreibende Attrappen. Das Nachladen übernimmt den Stand
// der Platte (`plattenStand`) in Reiter und Editor, wie `reloadFile` es für
// einen unveränderten Reiter tut.
const nachgeladen = [];
const gespeichert = [];
let plattenStand = null;
vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  reloadFile: async (p) => {
    nachgeladen.push(p);
    const { state: st } = await import('../../../src/renderer/modules/app/app-state.js');
    const { paneEditors: editoren } =
      await import('../../../src/renderer/modules/editor/editor.js');
    st.panes.forEach((pane, i) => {
      const tab = pane.tabs.find((x) => x.path === p);
      if (!tab) return;
      tab.content = plattenStand;
      tab.originalContent = plattenStand;
      tab.dirty = false;
      if (editoren[i]) editoren[i].state = EditorState.create({ doc: plattenStand });
    });
  },
}));
vi.mock('../../../src/renderer/modules/views/save-export.js', async (importOriginal) => ({
  ...(await importOriginal()),
  saveTab: async (paneIdx, tabIdx) => gespeichert.push({ paneIdx, tabIdx }),
}));

const {
  applyBufferEdit,
  bestaetigeLoeschZiele,
  runWindowAction,
  flushPendingBuffers,
  schliesseVorDemLoeschen,
} = await import('../../../src/renderer/modules/workflows/workflow-window.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors, scheduleIndexOverlay } =
  await import('../../../src/renderer/modules/editor/editor.js');

const PFAD = 'C:/Bereich/Ziel.md';
const PLATTE = '# Ziel\n## Protokoll\nalt\n';

function reiter(path, content, originalContent = content) {
  return { path, content, originalContent, dirty: content !== originalContent };
}

// Ein Fenster mit einer Spalte; der Reiter der Ziel-Datei aktiv oder nicht.
function fenster({ aktiv, content }) {
  const ziel = reiter(PFAD, content, PLATTE);
  const anderer = reiter('C:/Bereich/Anderes.md', 'x');
  state.panes = [{ tabs: [anderer, ziel], activeIndex: aktiv ? 1 : 0 }];
  state.activePaneIndex = 0;
  paneEditors.length = 0;
  const transaktionen = [];
  if (aktiv) {
    paneEditors[0] = {
      state: EditorState.create({ doc: content }),
      dispatch(spec) {
        transaktionen.push(spec);
        this.state = this.state.update(spec).state;
        ziel.content = this.state.doc.toString();
        ziel.dirty = ziel.content !== ziel.originalContent;
      },
    };
  }
  return { ziel, transaktionen };
}

const EINFUEGEN = {
  op: 'insert',
  position: { kind: 'under', heading: 'Protokoll' },
  text: '- neu',
};

beforeEach(() => {
  geoeffnet.length = 0;
  geschlossen.length = 0;
  antworten.length = 0;
  overlays.length = 0;
  merkmale.length = 0;
  schliessenErlaubt = true;
  closeTabEntfernt = false;
});

describe('Bearbeitung des eigenen Puffers', () => {
  it('aktives Dokument: eine Transaktion über den geänderten Bereich, ungespeichert erhalten', () => {
    const { ziel, transaktionen } = fenster({ aktiv: true, content: `${PLATTE}Eigener Zusatz\n` });
    expect(applyBufferEdit(PFAD, EINFUEGEN)).toEqual({ ok: true, changed: true });
    expect(transaktionen).toHaveLength(1);
    expect(transaktionen[0].changes).toEqual({ from: 20, to: 20, insert: '- neu\n' });
    expect(ziel.content).toBe('# Ziel\n## Protokoll\n- neu\nalt\nEigener Zusatz\n');
    expect(ziel.dirty).toBe(true);
  });

  it('nicht aktives Dokument: der ungespeicherte Stand des Reiters (AK5 der Story 4S-001103)', () => {
    const { ziel } = fenster({ aktiv: false, content: `${PLATTE}Eigener Zusatz\n` });
    expect(applyBufferEdit(PFAD, EINFUEGEN).ok).toBe(true);
    expect(ziel.content).toBe('# Ziel\n## Protokoll\n- neu\nalt\nEigener Zusatz\n');
    expect(ziel.dirty).toBe(true);
  });

  // 4T-003195: Workflow-Befehle suchen über den Titel, wie er im Quelltext steht.
  it('Überschrift mit Auszeichnung: ohne sie genannt unbekannt, nichts geschrieben', () => {
    const text = '# Ziel\n## Ein _schräges_ Protokoll\nalt\n## Danach\n';
    const edit = { ...EINFUEGEN, position: { kind: 'under', heading: 'Ein schräges Protokoll' } };
    const { ziel } = fenster({ aktiv: false, content: text });
    expect(applyBufferEdit(PFAD, edit)).toEqual({ ok: false, code: 'headingUnknown' });
    expect(ziel.content).toBe(text);
  });

  it('ein Fehlschlag der Bearbeitung ändert nichts und nennt den Code', () => {
    const { ziel } = fenster({ aktiv: false, content: PLATTE });
    expect(applyBufferEdit(PFAD, { op: 'replace', search: 'fehlt', replacement: 'x' })).toEqual({
      ok: false,
      code: 'textNotFound',
    });
    expect(ziel.content).toBe(PLATTE);
  });

  it('kein geöffnetes Dokument: bufferUnavailable', () => {
    fenster({ aktiv: false, content: PLATTE });
    expect(applyBufferEdit('C:/Bereich/Fremd.md', EINFUEGEN).code).toBe('bufferUnavailable');
  });

  it('runWindowAction bildet das Ergebnis des Schritts', async () => {
    fenster({ aktiv: true, content: PLATTE });
    const res = await runWindowAction({
      ok: true,
      line: 4,
      keyword: 'insert',
      window: { action: 'editOwnBuffer', path: PFAD, edit: EINFUEGEN },
    });
    expect(res).toEqual({
      ok: true,
      line: 4,
      keyword: 'insert',
      effect: { kind: 'edited', paths: [PFAD], via: 'ownBuffer' },
    });
  });
});

describe('Empfänger für Aufträge des Hauptprozesses', () => {
  it('antwortet mit der Kennung, Erfolg und Fehlschlag', async () => {
    // Ein Besitzer-Fenster hält immer einen geänderten Stand.
    fenster({
      aktiv: false,
      content: `${PLATTE}ungespeichert\n`,
    });
    expect(typeof auftragsEmpfaenger).toBe('function');
    auftragsEmpfaenger({ requestId: 'k-1', path: PFAD, edit: EINFUEGEN });
    auftragsEmpfaenger({
      requestId: 'k-2',
      path: PFAD,
      edit: { op: 'replace', search: 'fehlt', replacement: 'x' },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(antworten).toEqual([
      { requestId: 'k-1', ok: true, code: null, changed: true },
      { requestId: 'k-2', ok: false, code: 'textNotFound', changed: null },
    ]);
  });

  it('ein Auftrag ohne Kennung bleibt ohne Antwort', async () => {
    auftragsEmpfaenger({ path: PFAD, edit: EINFUEGEN });
    auftragsEmpfaenger(null);
    await new Promise((r) => setTimeout(r, 0));
    expect(antworten).toEqual([]);
  });
});

// 4T-002690 (Weg (i)): Lesen vor dem Urteil und Anwenden nur auf den
// beurteilten Stand; ein dazwischen geänderter Puffer bleibt unberührt.
describe('Lesen und Erwartung für das Urteil der Datenbank (4T-002690)', () => {
  it('ein Lese-Auftrag antwortet mit dem Stand des Editors, ohne etwas zu ändern', async () => {
    const { ziel, transaktionen } = fenster({ aktiv: true, content: `${PLATTE}Zusatz\n` });
    auftragsEmpfaenger({ requestId: 'k-3', path: PFAD, read: true });
    auftragsEmpfaenger({ requestId: 'k-4', path: 'C:/Bereich/Fremd.md', read: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(antworten).toEqual([
      { requestId: 'k-3', ok: true, code: null, changed: null, text: `${PLATTE}Zusatz\n` },
      { requestId: 'k-4', ok: false, code: 'bufferUnavailable', changed: null },
    ]);
    expect(transaktionen).toHaveLength(0);
    expect(ziel.content).toBe(`${PLATTE}Zusatz\n`);
  });

  it('mit der gelesenen Erwartung wird angewendet, mit einer anderen nichts (bufferChanged)', async () => {
    const { ziel, transaktionen } = fenster({ aktiv: true, content: PLATTE });
    expect(applyBufferEdit(PFAD, EINFUEGEN, `${PLATTE}inzwischen getippt\n`)).toEqual({
      ok: false,
      code: 'bufferChanged',
    });
    expect(transaktionen).toHaveLength(0);
    expect(ziel.content).toBe(PLATTE);
    expect(applyBufferEdit(PFAD, EINFUEGEN, PLATTE)).toEqual({ ok: true, changed: true });
    expect(ziel.content).toBe('# Ziel\n## Protokoll\n- neu\nalt\n');
  });

  it('der Handgriff des eigenen Puffers und der Auftrag eines fremden tragen die Erwartung', async () => {
    const { ziel } = fenster({ aktiv: false, content: PLATTE });
    const res = await runWindowAction({
      ok: true,
      line: 4,
      keyword: 'insert',
      window: { action: 'editOwnBuffer', path: PFAD, edit: EINFUEGEN, expected: 'anders' },
    });
    expect(res).toMatchObject({ ok: false, code: 'bufferChanged', detail: { path: PFAD } });
    auftragsEmpfaenger({ requestId: 'k-5', path: PFAD, edit: EINFUEGEN, expected: 'anders' });
    await new Promise((r) => setTimeout(r, 0));
    expect(antworten).toEqual([
      { requestId: 'k-5', ok: false, code: 'bufferChanged', changed: null },
    ]);
    expect(ziel.content).toBe(PLATTE);
  });
});

describe('open und close', () => {
  // Die vorgegebene Antwort der Masken-Attrappe gilt je Fall; zurückgesetzt wird
  // auch nach einem gescheiterten Fall, damit er die folgenden nicht mitreißt.
  afterEach(() => {
    maskenAntwort = 'geoeffnet';
  });

  it('open über den gewöhnlichen Öffnen-Weg in der aktiven Spalte', async () => {
    fenster({ aktiv: false, content: PLATTE });
    const res = await runWindowAction({
      ok: true,
      line: 2,
      keyword: 'open',
      window: { action: 'open', path: PFAD },
    });
    expect(geoeffnet).toEqual([{ paneIdx: 0, paths: [PFAD] }]);
    expect(res.effect.kind).toBe('opened');
  });

  // 4T-002548 (AK1): db-open öffnet den vom Hauptprozess aufgelösten Datensatz.
  it('dbOpen öffnet die Standard-Maske eines Datensatzes und einer Neuanlage', async () => {
    masken.length = 0;
    const TABELLE = '/b/Daten/Library.md';
    const handgriff = (window) =>
      runWindowAction({ ok: true, line: 4, keyword: 'db-open', window });
    const offen = await handgriff({
      action: 'dbOpen',
      path: TABELLE,
      record: 'r-00001',
      neu: false,
    });
    expect(offen).toEqual({
      ok: true,
      line: 4,
      keyword: 'db-open',
      effect: { kind: 'opened', paths: [TABELLE], via: 'window' },
    });
    await handgriff({ action: 'dbOpen', path: TABELLE, record: 'r-00004', neu: true });
    expect(masken).toEqual([
      { tabellenPfad: TABELLE, kennung: 'r-00001', optionen: { neu: false } },
      { tabellenPfad: TABELLE, kennung: 'r-00004', optionen: { neu: true } },
    ]);
  });

  // 4T-002548 (AK5, Nachzug nach der Entscheidung vom 2026-11-12): Der Schritt
  // wartet auf die Antwort der Rückfrage bei ungespeicherter Bearbeitung.
  it('dbOpen: «Weiter bearbeiten» beendet den Schritt mit eigenem Grund', async () => {
    masken.length = 0;
    maskenAntwort = 'zurueck';
    const res = await runWindowAction({
      ok: true,
      line: 6,
      keyword: 'db-open',
      window: { action: 'dbOpen', path: '/b/Daten/Library.md', record: 'r-00002', neu: false },
    });
    expect(res).toEqual({
      ok: false,
      line: 6,
      keyword: 'db-open',
      code: 'dbOpenEditContinued',
      detail: { path: '/b/Daten/Library.md' },
    });
    expect(masken).toHaveLength(1);
  });

  it('dbOpen: eine Rückfrage, die ohne Antwort endet, beendet den Schritt mit Grund', async () => {
    maskenAntwort = 'verschwunden';
    const res = await runWindowAction({
      ok: true,
      line: 6,
      keyword: 'db-open',
      window: { action: 'dbOpen', path: '/b/Daten/Library.md', record: 'r-00002', neu: false },
    });
    expect(res).toMatchObject({ ok: false, code: 'dbOpenFormClosed' });
  });

  it('dbOpen ohne Kennung öffnet nichts und ist ein ungültiger Schritt', async () => {
    masken.length = 0;
    const res = await runWindowAction({
      ok: true,
      line: 4,
      keyword: 'db-open',
      window: { action: 'dbOpen', path: '/b/Daten/Library.md', record: '', neu: true },
    });
    expect(res).toMatchObject({ ok: false, code: 'invalidStep' });
    expect(masken).toEqual([]);
  });

  it('close schließt das Dokument; ein nicht geöffnetes gelingt ohne Änderung (E3)', async () => {
    fenster({ aktiv: false, content: PLATTE });
    const zu = await runWindowAction({
      ok: true,
      line: 2,
      keyword: 'close',
      window: { action: 'close', path: PFAD },
    });
    expect(geschlossen).toEqual([{ paneIdx: 0, tabIdx: 1 }]);
    expect(zu.effect.kind).toBe('closed');
    const nie = await runWindowAction({
      ok: true,
      line: 3,
      keyword: 'close',
      window: { action: 'close', path: 'C:/Bereich/Nie.md' },
    });
    expect(nie.effect.kind).toBe('unchanged');
  });

  it('«Abbrechen» in der Speicher-Rückfrage beendet den Lauf mit closeCanceled (E6)', async () => {
    fenster({ aktiv: false, content: `${PLATTE}ungespeichert` });
    schliessenErlaubt = false;
    const res = await runWindowAction({
      ok: true,
      line: 7,
      keyword: 'close',
      window: { action: 'close', path: PFAD },
    });
    expect(res).toEqual({
      ok: false,
      line: 7,
      keyword: 'close',
      code: 'closeCanceled',
      detail: { path: PFAD },
    });
  });
});

describe('flushPendingBuffers', () => {
  it('meldet einen anstehenden Puffer-Stand sofort statt nach dem Zeitgeber', async () => {
    const { ziel } = fenster({ aktiv: false, content: `${PLATTE}neu` });
    scheduleIndexOverlay(ziel);
    expect(overlays).toEqual([]);
    await flushPendingBuffers();
    expect(overlays).toEqual([{ p: PFAD, c: `${PLATTE}neu` }]);
  });

  // 4T-002812 (Epic 3E-000444): Die Meldung trägt das Merkmal «ungespeichert»
  // aus tab.dirty, und ein auf den gespeicherten Text zurückgetippter Reiter
  // wird vor einem Inhalts-Schritt ebenso sofort gemeldet. Ohne das hielte der
  // Hauptprozess das Fenster noch bis zum Ablauf der Verzögerung für das
  // Schreibziel.
  it('4T-002812: meldet das Merkmal «ungespeichert», auch für einen unveränderten Reiter', async () => {
    const { ziel } = fenster({ aktiv: false, content: `${PLATTE}neu` });
    scheduleIndexOverlay(ziel);
    await flushPendingBuffers();
    expect(merkmale).toEqual([{ p: PFAD, u: true }]);
    ziel.content = PLATTE;
    ziel.dirty = false;
    scheduleIndexOverlay(ziel);
    await flushPendingBuffers();
    expect(overlays.at(-1)).toEqual({ p: PFAD, c: PLATTE });
    expect(merkmale.at(-1)).toEqual({ p: PFAD, u: false });
  });
});

// 4T-002424 (Story 4S-001135, Regeln P1, P3, P5): Abhaken über den Weg der
// Aufgaben-Abfrage (`toggleTaskFromQuery`, echt) und das Schließen der Reiter
// vor `delete`.
describe('completeTask über den Weg der Aufgaben-Abfrage', () => {
  const AUFGABE = '- [ ] Rückblick schreiben';
  const handgriff = (taskText = AUFGABE, line = 4) => ({
    ok: true,
    line: 9,
    keyword: 'complete-task',
    window: { action: 'completeTask', path: PFAD, line, taskText },
  });

  it('nicht aktives, ungespeichertes Dokument: abgehakt im Puffer, Platte unberührt (AK5)', async () => {
    const { ziel } = fenster({ aktiv: false, content: `${PLATTE}${AUFGABE}\n` });
    window.api.applyTaskLineEdit = vi.fn(async () => ({ ok: true }));
    const res = await runWindowAction(handgriff());
    expect(res).toEqual({
      ok: true,
      line: 9,
      keyword: 'complete-task',
      effect: { kind: 'edited', paths: [PFAD], via: 'taskToggle' },
    });
    expect(ziel.content).toBe(`${PLATTE}- [x] Rückblick schreiben\n`);
    expect(ziel.dirty).toBe(true);
    expect(window.api.applyTaskLineEdit).not.toHaveBeenCalled();
  });

  it('aktives, ungespeichertes Dokument: eine Editor-Transaktion, die getippte Zeile bleibt', async () => {
    const { ziel, transaktionen } = fenster({
      aktiv: true,
      content: `${PLATTE}${AUFGABE}\ngetippt`,
    });
    expect((await runWindowAction(handgriff())).ok).toBe(true);
    expect(transaktionen).toHaveLength(1);
    expect(ziel.content).toBe(`${PLATTE}- [x] Rückblick schreiben\ngetippt`);
  });

  it('geschlossene Datei: geschrieben über den Zeilen-Weg des Hauptprozesses', async () => {
    state.panes = [{ tabs: [], activeIndex: -1 }];
    window.api.applyTaskLineEdit = vi.fn(async () => ({ ok: true }));
    expect((await runWindowAction(handgriff())).ok).toBe(true);
    expect(window.api.applyTaskLineEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        filePath: PFAD,
        line: 4,
        expectedText: AUFGABE,
        // Erledigt-Datum nach der Regel der Aufgaben-Abfrage (Augmenter der
        // Erweiterung «Aufgaben», hier eingeschaltet).
        newText: expect.stringMatching(/^- \[x\] Rückblick schreiben ✅ \d{4}-\d{2}-\d{2}$/),
      }),
    );
  });

  // 4T-002812 (Zweitblick des Epics 3E-000444, Runde 2, Befund 1): Ein
  // voriger Schritt hat das unveränderte, aktive Dokument auf die Platte
  // geschrieben; der Reiter trägt noch den Stand davor.
  describe('aktives, unverändertes Dokument folgt vor dem Abhaken der Platte', () => {
    beforeEach(() => {
      nachgeladen.length = 0;
      gespeichert.length = 0;
    });

    it('eben angehängte Aufgabe: erst nachgeladen, dann im Editor abgehakt und gespeichert', async () => {
      const { ziel } = fenster({ aktiv: true, content: PLATTE });
      plattenStand = `${PLATTE}${AUFGABE}\n`;
      window.api.readFile = vi.fn(async () => ({ ok: true, content: plattenStand }));
      const res = await runWindowAction(handgriff());
      expect(res).toMatchObject({ ok: true, effect: { via: 'taskToggle' } });
      expect(nachgeladen).toEqual([PFAD]);
      expect(ziel.content).toMatch(/^# Ziel\n## Protokoll\nalt\n- \[x\] Rückblick schreiben/);
      expect(gespeichert).toEqual([{ paneIdx: 0, tabIdx: 1 }]);
    });

    it('Platte gleich dem Reiter: kein Nachladen', async () => {
      const inhalt = `${PLATTE}${AUFGABE}\n`;
      fenster({ aktiv: true, content: inhalt });
      // Gleicher Stand: Der Reiter gilt als unverändert gegenüber der Platte.
      state.panes[0].tabs[1].originalContent = inhalt;
      state.panes[0].tabs[1].dirty = false;
      window.api.readFile = vi.fn(async () => ({ ok: true, content: inhalt }));
      expect((await runWindowAction(handgriff())).ok).toBe(true);
      expect(nachgeladen).toEqual([]);
    });

    it('ungespeicherter Reiter: weder gelesen noch nachgeladen', async () => {
      fenster({ aktiv: true, content: `${PLATTE}${AUFGABE}\ngetippt` });
      window.api.readFile = vi.fn(async () => ({ ok: true, content: PLATTE }));
      expect((await runWindowAction(handgriff())).ok).toBe(true);
      expect(window.api.readFile).not.toHaveBeenCalled();
      expect(nachgeladen).toEqual([]);
    });
  });

  it('die Zeile ist nicht mehr da: taskConflict', async () => {
    fenster({ aktiv: false, content: `${PLATTE}geändert\n` });
    const res = await runWindowAction(handgriff());
    expect(res).toMatchObject({ ok: false, code: 'taskConflict', detail: { path: PFAD } });
  });
});

describe('schliesseVorDemLoeschen', () => {
  beforeEach(() => {
    state.areaPath = 'C:/Bereich';
    window.api.relative = (von, nach) =>
      nach.startsWith(`${von}/`) ? nach.slice(von.length + 1) : nach;
  });

  it('schließt die Reiter auf das Ziel und auf Dateien darunter, sonst keinen', async () => {
    const tabs = [
      reiter('C:/Bereich/Alt/a.md', 'a'),
      reiter('C:/Bereich/Altbau.md', 'b'),
      reiter('C:/Bereich/alt/Unter/c.md', 'c'),
    ];
    state.panes = [{ tabs, activeIndex: 0 }];
    closeTabEntfernt = true;
    expect(await schliesseVorDemLoeschen('Alt')).toBe(true);
    expect(state.panes[0].tabs.map((t) => t.path)).toEqual(['C:/Bereich/Altbau.md']);
  });

  it('«Abbrechen» der Speicher-Rückfrage: false, nichts weiter geschlossen', async () => {
    state.panes = [{ tabs: [reiter('C:/Bereich/x.md', 'x', 'alt')], activeIndex: 0 }];
    schliessenErlaubt = false;
    expect(await schliesseVorDemLoeschen('x.md')).toBe(false);
    expect(geschlossen).toEqual([{ paneIdx: 0, tabIdx: 0 }]);
  });
});

// 4T-002545 (D3, AK6): dieselbe eine Bestätigung nennt die Datensätze der
// `db-delete`; dann sprechen Titel und Satz vom Löschen statt allein vom Papierkorb.
describe('Bestätigung der Lösch-Ziele (4T-002545)', () => {
  beforeEach(() => {
    dialoge.length = 0;
  });

  it('ohne Datensätze unverändert: Dateien, Papierkorb-Titel und -Satz', async () => {
    expect(await bestaetigeLoeschZiele('A', ['Alt.md'])).toBe(true);
    expect(dialoge[0]).toMatchObject({
      title: 'workflow.loeschen.titel',
      summary: 'workflow.loeschen.text',
      sections: [{ rows: [{ text: 'Alt.md' }] }],
    });
  });

  it('mit Datensätzen: je Datensatz eine Zeile, Titel und Satz des Löschens', async () => {
    await bestaetigeLoeschZiele('A', ['Alt.md'], [{ table: 'Library', record: 'Solaris' }]);
    expect(dialoge[0]).toMatchObject({
      title: 'workflow.loeschen.titelMitDatensaetzen',
      summary: 'workflow.loeschen.textMitDatensaetzen',
      sections: [{ rows: [{ text: 'Alt.md' }, { text: 'workflow.loeschen.datensatz' }] }],
    });
  });

  // 4T-002547: je Art des Ziels ein eigener Satz; den Wortlaut prüft
  // `workflow-loeschen-worte.test.js` mit der deutschen Sprachdatei.
  it('ein erst im Lauf feststehendes Ziel bekommt den Satz seiner Art', async () => {
    await bestaetigeLoeschZiele(
      'A',
      [],
      [
        { table: 'L', record: '{{record:id}}', art: 'schleife', query: 'Q.md', max: 500 },
        { table: 'L', record: '{{created:neu}}', art: 'erstellt' },
        { table: 'L', record: 'x{{record:id}}', art: 'offen' },
      ],
    );
    expect(dialoge[0].sections[0].rows).toEqual([
      { text: 'workflow.loeschen.datensatzSchleife' },
      { text: 'workflow.loeschen.datensatzErstellt' },
      { text: 'workflow.loeschen.datensatzOffen' },
    ]);
  });
});
