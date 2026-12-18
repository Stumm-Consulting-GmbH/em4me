// @vitest-environment jsdom
// Zug 3E-000406, Nachzug auf 1.164.0 (Zweitblick vom 2026-12-09, Befund 1 der
// Anzeige): Bricht der Anwender bei «Speichern unter» die Rückfrage zur
// geänderten Tabellen-Definition ab, antwortet der Kanal `file:saveAs` mit
// `{ ok: false, reason: 'definitionCanceled' }` (`frageDefinition` in
// src/main/ipc/files-speichern.js). Geschrieben ist dann nichts, und es gibt
// keinen Fehler zu melden; vorher erschien der Fehler-Dialog.
//
// Belegt wird an den drei Wegen, die über `api.saveFileAs` schreiben
// («Speichern unter», portabler Export, Ausgabe der Canvas-Fläche als JSON
// Canvas):
// - Bei `definitionCanceled` und beim Abbruch des Datei-Dialogs
//   (`canceled: true`) kommt der Fehler-Dialog `api.showSaveError` nicht, und
//   der Weg liefert false.
// - Jeder andere Fehlschlag wird weiterhin gemeldet, auch eine fehlende Antwort.
// Dazu die Ausfuhr `istStillerAbbruch` selbst.
//
// Echte Module: save-export.js samt views.js und app-state.js; nachgebildet ist
// der Hauptprozess über `window.api` (api-stub.js, ergänzt um die hier
// gebrauchten Kanäle). Die Canvas-Einbettung ist ersetzt, weil die echte eine
// offene Ansicht samt DOM bräuchte (Vorbild canvas-austausch-export.test.js).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import './api-stub.js';

let gewaehlt = null;
vi.mock('../../../src/renderer/modules/canvas/canvas-pane.js', () => ({
  aktiveCanvasFlaeche: () => gewaehlt,
  // Der Mermaid-Render-Weg trägt sich beim Laden mit seinem Teilbaum-Schritt
  // hier ein; ohne diesen Namen bricht schon der Import von save-export.js.
  registriereCanvasTeilbaumSchritte: () => {},
}));

// Nachbildung des Hauptprozesses: Die Antwort des Kanals steht in einer
// Variablen, jeder Aufruf wird aufgezeichnet.
let speicherAntwort;
const aufrufe = { saveFileAs: [], showSaveError: [], bericht: [] };

window.api.saveFileAs = async (vorschlag, inhalt, art) => {
  aufrufe.saveFileAs.push({ vorschlag, inhalt, art });
  return speicherAntwort;
};
window.api.showSaveError = async (angabe) => {
  aufrufe.showSaveError.push(angabe);
};
window.api.showCanvasExchangeReport = async (bericht) => {
  aufrufe.bericht.push(bericht);
};
// Die Umwandlung zum portablen Text ist nicht Gegenstand.
window.api.convertMarkdownPortable = (text) => text;

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const {
  istStillerAbbruch,
  saveTabAs,
  saveCurrentTabAs,
  exportCurrentTabAsPortable,
  exportCurrentCanvasAsJsonCanvas,
} = await import('../../../src/renderer/modules/views/save-export.js');
const { parseCanvasFence } = await import('../../../src/shared/canvas/canvas-core.js');

const PFAD = 'C:\\Bereich\\Library.md';
const ZIEL = 'C:\\Bereich\\Kopie.md';
const GESPEICHERT = '---\ndb-table:\n  fields:\n    - name: title\n---\n\n# Library\n';
const GEAENDERT = '---\ndb-table:\n  fields:\n    - name: titel\n---\n\n# Library\n';
const FLAECHE = '!karte k1 x=0 y=0 b=220 h=120\nEine Karte';

// Die beiden Antworten, nach denen nichts zu melden ist.
const ABGEBROCHEN_RUECKFRAGE = { ok: false, reason: 'definitionCanceled' };
const ABGEBROCHEN_DIALOG = { ok: false, canceled: true };
// Ein Fehlschlag, wie ihn der Kanal bei einem Zusammenstoß liefert.
const ZUSAMMENSTOSS = { ok: false, reason: 'collision', code: 'collision', pfad: ZIEL };
// Die Antwort, wenn der Hauptprozess eine als Schema-Änderung ausgeführte
// Änderung der Tabellen-Definition abweist (`frageDefinition` in
// src/main/ipc/files-speichern.js): der Satz der Abweisung in `error` und `satz`.
const ABWEISUNGS_SATZ =
  'Nicht ausgeführt: Ihre Rolle darf die Definition dieser Tabelle nicht ändern.';
const ABGEWIESEN = { ok: false, error: ABWEISUNGS_SATZ, satz: ABWEISUNGS_SATZ };

// Ein Reiter mit Pfad und ungespeicherter Änderung, aktiv in Spalte 0.
function oeffneGeaendert() {
  const tab = createTab(PFAD, GESPEICHERT, { viewMode: 'rendered' });
  tab.content = GEAENDERT;
  tab.dirty = true;
  state.panes.length = 1;
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  state.activePaneIndex = 0;
  return tab;
}

beforeEach(() => {
  speicherAntwort = ABGEBROCHEN_RUECKFRAGE;
  aufrufe.saveFileAs.length = 0;
  aufrufe.showSaveError.length = 0;
  aufrufe.bericht.length = 0;
  gewaehlt = {
    flaeche: { model: parseCanvasFence(FLAECHE), rumpf: FLAECHE },
    dokumentPfad: null,
    uebrige: 0,
  };
});

describe('istStillerAbbruch (Zug 3E-000406)', () => {
  it.each([
    ['Abbruch der Rückfrage zur Definition', ABGEBROCHEN_RUECKFRAGE],
    ['Abbruch des Datei-Dialogs', ABGEBROCHEN_DIALOG],
  ])('%s ist ein stiller Abbruch', (_name, antwort) => {
    expect(istStillerAbbruch(antwort)).toBe(true);
  });

  it.each([
    ['ein Zusammenstoß', ZUSAMMENSTOSS],
    ['«belegt»', { ok: false, reason: 'busy', code: 'busy' }],
    ['ein Fehlschlag ohne Grund', { ok: false }],
    ['ein Fehlschlag mit canceled: false', { ok: false, canceled: false }],
    ['ein Schreibfehler', { ok: false, code: 'ENOSPC', error: 'Platte voll' }],
    ['eine fehlende Antwort (null)', null],
    ['eine fehlende Antwort (undefined)', undefined],
  ])('%s ist kein stiller Abbruch', (_name, antwort) => {
    expect(istStillerAbbruch(antwort)).toBe(false);
  });
});

// Die drei Wege über `api.saveFileAs`. `rueckfallPfad` ist der Pfad, den der Weg
// dem Fehler-Dialog nennt, wenn die Antwort keinen trägt.
const WEGE = [
  ['Speichern unter', () => saveTabAs(0, 0), PFAD],
  ['Speichern unter des aktiven Reiters', () => saveCurrentTabAs(), PFAD],
  ['portabler Export', () => exportCurrentTabAsPortable(), 'C:\\Bereich\\Library-portable.md'],
  ['Ausgabe als JSON Canvas', () => exportCurrentCanvasAsJsonCanvas(), ''],
];

describe.each(WEGE)('%s (Zug 3E-000406)', (_weg, starte, rueckfallPfad) => {
  it.each([
    ['dem Abbruch der Rückfrage zur Definition', ABGEBROCHEN_RUECKFRAGE],
    ['dem Abbruch des Datei-Dialogs', ABGEBROCHEN_DIALOG],
  ])('endet nach %s ohne Fehler-Dialog', async (_name, antwort) => {
    const tab = oeffneGeaendert();
    speicherAntwort = antwort;

    expect(await starte()).toBe(false);

    // Der Weg hat den Kanal erreicht und seine Antwort bekommen.
    expect(aufrufe.saveFileAs).toHaveLength(1);
    expect(aufrufe.showSaveError).toEqual([]);
    expect(aufrufe.bericht).toEqual([]);
    // Der Reiter bleibt, wie er war: geändert und an seinem Pfad.
    expect(tab.path).toBe(PFAD);
    expect(tab.content).toBe(GEAENDERT);
    expect(tab.originalContent).toBe(GESPEICHERT);
    expect(tab.dirty).toBe(true);
  });

  it('meldet einen Zusammenstoß weiterhin im Fehler-Dialog', async () => {
    const tab = oeffneGeaendert();
    speicherAntwort = ZUSAMMENSTOSS;

    expect(await starte()).toBe(false);

    expect(aufrufe.saveFileAs).toHaveLength(1);
    expect(aufrufe.showSaveError).toEqual([{ pfad: ZIEL, code: 'collision' }]);
    expect(tab.path).toBe(PFAD);
    expect(tab.dirty).toBe(true);
  });

  it('meldet eine fehlende Antwort weiterhin im Fehler-Dialog', async () => {
    oeffneGeaendert();
    speicherAntwort = null;

    expect(await starte()).toBe(false);

    expect(aufrufe.saveFileAs).toHaveLength(1);
    expect(aufrufe.showSaveError).toEqual([{ pfad: rueckfallPfad, code: 'unknown' }]);
  });

  // Zweitblick des Zugs, Runde 3 (2026-12-11): Der Fehler-Dialog zeigt allein
  // `satz`. Die Angabe des Anzeige-Prozesses (`speicherFehlerAngabe`) muss ihn
  // deshalb durchreichen; `error` reist nur als `roh` fürs Protokoll mit. Ohne
  // die Durchreichung stünde im Dialog der Satz zum unerwarteten Fehler.
  it('reicht den Satz einer Abweisung an den Fehler-Dialog durch', async () => {
    const tab = oeffneGeaendert();
    speicherAntwort = ABGEWIESEN;

    expect(await starte()).toBe(false);

    expect(aufrufe.saveFileAs).toHaveLength(1);
    expect(aufrufe.showSaveError).toEqual([
      { pfad: rueckfallPfad, code: 'unknown', satz: ABWEISUNGS_SATZ, roh: ABWEISUNGS_SATZ },
    ]);
    expect(tab.dirty).toBe(true);
  });
});
