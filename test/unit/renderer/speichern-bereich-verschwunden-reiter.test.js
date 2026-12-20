// @vitest-environment jsdom
// 4T-003204 (Bündel 3E-000494): Speichern von Hand, wenn der Ordner des
// Bereichs verschwunden ist, im Anzeige-Prozess.
//
// Antwortet der Hauptprozess beim Speichern mit `code: 'bereichFehlt'`, ist
// nichts geschrieben. Belegt wird hier, dass `saveTab` dann nicht den
// Fehler-Dialog (`api.showSaveError`) zeigt, sondern nach dem Freigeben der
// Speicher-Reihe den Dialog «Ordner des Bereichs fehlt»
// (`api.showAreaMissing`) mit seinen drei Auswegen:
// (e) «Abbrechen»: Ergebnis false, der Reiter bleibt, wie er ist.
// (f-R) «Erneut versuchen»: ein zweites Speichern am selben Pfad.
// (b-R) «Speichern unter…»: Bei einem Ziel außerhalb des Bereichs behält der
//       Reiter seinen Pfad und gilt als gespeichert, solange während des
//       Schreibens nichts getippt wurde; die Gegenprobe tippt.
// (Kein Hänger) Der Weg über «Speichern unter…» endet, obwohl er sich in die
//       Reihe desselben Pfads einreiht.
// Dazu das Hintergrund-Speichern: kein Dialog, Hinweis `statusbar.areaMissing`.
//
// Echte Module: save-export.js (`saveTab`, `saveTabAs`, `schreibeReiter`,
// `reiheSpeichern`), views.js (`performAutoSave`, `showStatusbarHint` schreibt
// in `#statusbar-hint` der API-Nachbildung), tabs.js und app-state.js.
// Nachgebildet ist allein der Hauptprozess über `window.api` (api-stub.js,
// ergänzt um die hier gebrauchten Kanäle; Vorbild
// speichern-belegt-reiter.test.js).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './api-stub.js';

// Spalten-Markup, so weit Aktivieren und Schließen es anfassen (Vorbild
// speichern-belegt-reiter.test.js).
for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <div class="tabbar"></div>
    <div class="content view-split">
      <section class="pane pane-source"><div class="pane-source-editor"></div></section>
      <section class="pane pane-rendered"><article class="markdown-body"></article></section>
      <section class="pane pane-system"></section>
      <section class="pane pane-mindmap"></section>
    </div>
  `;
}
document.body.insertAdjacentHTML(
  'beforeend',
  '<button id="btn-wrap"></button><button id="btn-numbers"></button>',
);

// Nachbildung des Hauptprozesses: jede Antwort steht in einer Variablen oder
// Funktion, jeder Aufruf wird aufgezeichnet.
const FEHLT = { ok: false, code: 'bereichFehlt', error: 'bereichFehlt' };
let speicherAntwort;
let speicherUnterAntwort;
let bereichsWahl;
const aufrufe = {
  saveFile: [],
  saveFileAs: [],
  showSaveError: [],
  showAreaMissing: [],
};

window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
window.api.renderMarkdown = () => '';
window.api.getFileTimes = async () => ({ birthtimeMs: 0 });
window.api.unwatchFile = async () => {};
window.api.watchFile = async () => {};
window.api.clearIndexOverlay = async () => {};
window.api.saveDrafts = async () => {};
window.api.calendarGetConfig = async () => ({ ok: false });
window.api.saveFile = async (pfad, inhalt, optionen) => {
  aufrufe.saveFile.push({ pfad, inhalt, optionen });
  return typeof speicherAntwort === 'function'
    ? speicherAntwort(aufrufe.saveFile.length)
    : speicherAntwort;
};
window.api.saveFileAs = async (vorschlag, inhalt) => {
  aufrufe.saveFileAs.push({ vorschlag, inhalt });
  return typeof speicherUnterAntwort === 'function' ? speicherUnterAntwort() : speicherUnterAntwort;
};
window.api.showSaveError = async (angabe) => {
  aufrufe.showSaveError.push(angabe);
};
window.api.showAreaMissing = async (angabe) => {
  aufrufe.showAreaMissing.push(angabe);
  return bereichsWahl;
};

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const { saveTab } = await import('../../../src/renderer/modules/views/save-export.js');
const { performAutoSave } = await import('../../../src/renderer/modules/views/views.js');
const { closeTab } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { t } = await import('../../../src/renderer/i18n.js');

const PFAD = 'C:\\Bereich\\Notizen\\Weg.md';
const NEU = 'C:\\Gerettet\\Weg.md';
const GESPEICHERT = '# Weg\n\nAlter Stand.\n';
const GEAENDERT = '# Weg\n\nNeuer Stand, noch nicht geschrieben.\n';

const hinweis = () => document.getElementById('statusbar-hint');

// Ein Reiter mit Pfad und ungespeicherter Änderung, aktiv in Spalte 0.
function oeffneGeaendert() {
  const tab = createTab(PFAD, GESPEICHERT, { viewMode: 'rendered' });
  tab.name = 'Weg.md';
  tab.content = GEAENDERT;
  tab.dirty = true;
  state.panes.length = 1;
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  state.activePaneIndex = 0;
  return tab;
}

// Ein Ablauf darf nicht hängen: Läuft die Zeitgrenze ab, ist das Ergebnis
// die Marke statt des Ja/Nein des Speicherns.
const ZEITGRENZE = Symbol('zeitgrenze');
function mitZeitgrenze(versprechen, ms = 3000) {
  let uhr;
  const grenze = new Promise((fertig) => {
    uhr = setTimeout(() => fertig(ZEITGRENZE), ms);
  });
  return Promise.race([versprechen, grenze]).finally(() => clearTimeout(uhr));
}

beforeEach(() => {
  speicherAntwort = FEHLT;
  speicherUnterAntwort = { ok: false, canceled: true };
  bereichsWahl = 'cancel';
  for (const liste of Object.values(aufrufe)) liste.length = 0;
  hinweis().textContent = '';
  hinweis().className = '';
});

afterEach(async () => {
  state.autoSave = false;
  for (let p = state.panes.length - 1; p >= 0; p--) {
    for (let i = state.panes[p].tabs.length - 1; i >= 0; i--) {
      await closeTab(p, i, { skipDirtyCheck: true });
    }
  }
  state.panes.length = 1;
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
  state.activePaneIndex = 0;
});

describe('Speichern von Hand bei fehlendem Bereichs-Ordner (4T-003204)', () => {
  it('(e) «Abbrechen»: Ergebnis false, der Reiter bleibt unverändert, kein Fehler-Dialog', async () => {
    const tab = oeffneGeaendert();
    bereichsWahl = 'cancel';

    expect(await saveTab(0, 0)).toBe(false);

    expect(aufrufe.saveFile).toHaveLength(1);
    expect(aufrufe.saveFile[0].pfad).toBe(PFAD);
    expect(aufrufe.showAreaMissing).toEqual([{ pfad: PFAD }]);
    expect(aufrufe.showSaveError).toHaveLength(0);
    expect(aufrufe.saveFileAs).toHaveLength(0);
    expect(tab.content).toBe(GEAENDERT);
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(GESPEICHERT);
    expect(tab.path).toBe(PFAD);
    expect(state.panes[0].tabs).toEqual([tab]);
  });

  it('(f-R) «Erneut versuchen» speichert am selben Pfad, ist der Ordner zurück', async () => {
    const tab = oeffneGeaendert();
    bereichsWahl = 'retry';
    speicherAntwort = (nr) => (nr === 1 ? FEHLT : { ok: true, path: PFAD });

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(true);

    expect(aufrufe.saveFile.map((a) => a.pfad)).toEqual([PFAD, PFAD]);
    expect(aufrufe.saveFile[1].inhalt).toBe(GEAENDERT);
    expect(aufrufe.showAreaMissing).toHaveLength(1);
    expect(aufrufe.showSaveError).toHaveLength(0);
    expect(tab.dirty).toBe(false);
    expect(tab.originalContent).toBe(GEAENDERT);
    expect(tab.path).toBe(PFAD);
  });

  it('(f-R) «Erneut versuchen» bei weiter fehlendem Ordner fragt erneut', async () => {
    const tab = oeffneGeaendert();
    let runde = 0;
    window.api.showAreaMissing = async (angabe) => {
      aufrufe.showAreaMissing.push(angabe);
      runde += 1;
      return runde === 1 ? 'retry' : 'cancel';
    };
    try {
      expect(await mitZeitgrenze(saveTab(0, 0))).toBe(false);
    } finally {
      window.api.showAreaMissing = async (angabe) => {
        aufrufe.showAreaMissing.push(angabe);
        return bereichsWahl;
      };
    }

    expect(aufrufe.saveFile).toHaveLength(2);
    expect(aufrufe.showAreaMissing).toHaveLength(2);
    expect(aufrufe.showSaveError).toHaveLength(0);
    expect(tab.dirty).toBe(true);
  });

  it('(b-R) «Speichern unter…» an ein Ziel außerhalb: Ergebnis true, der Reiter behält seinen Pfad und gilt als gespeichert', async () => {
    const tab = oeffneGeaendert();
    bereichsWahl = 'saveAs';
    speicherUnterAntwort = { ok: true, path: NEU, ausserhalbBereich: true };

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(true);

    expect(aufrufe.saveFileAs).toEqual([{ vorschlag: PFAD, inhalt: GEAENDERT }]);
    expect(aufrufe.showSaveError).toHaveLength(0);
    expect(tab.path).toBe(PFAD);
    expect(tab.dirty).toBe(false);
    expect(tab.originalContent).toBe(GEAENDERT);
    expect(tab.content).toBe(GEAENDERT);
  });

  it('(b-R) Gegenprobe: Wird während «Speichern unter…» getippt, bleibt der Reiter geändert und das Ergebnis false', async () => {
    const tab = oeffneGeaendert();
    bereichsWahl = 'saveAs';
    const GETIPPT = `${GEAENDERT}Während des Schreibens getippt.\n`;
    speicherUnterAntwort = () => {
      tab.content = GETIPPT;
      return { ok: true, path: NEU, ausserhalbBereich: true };
    };

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(false);

    expect(tab.path).toBe(PFAD);
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(GESPEICHERT);
    expect(tab.content).toBe(GETIPPT);
    expect(aufrufe.showSaveError).toHaveLength(0);
  });

  it('(b-R) «Speichern unter…» mit Abbruch im Datei-Dialog: Ergebnis false, der Reiter bleibt geändert', async () => {
    const tab = oeffneGeaendert();
    bereichsWahl = 'saveAs';
    speicherUnterAntwort = { ok: false, canceled: true };

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(false);

    expect(aufrufe.saveFileAs).toHaveLength(1);
    expect(aufrufe.showSaveError).toHaveLength(0);
    expect(tab.path).toBe(PFAD);
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(GESPEICHERT);
  });

  it('(Kein Hänger) der Weg über «Speichern unter…» endet, obwohl er sich in die Reihe desselben Pfads einreiht', async () => {
    oeffneGeaendert();
    bereichsWahl = 'saveAs';
    speicherUnterAntwort = { ok: true, path: NEU, ausserhalbBereich: true };

    const ergebnis = await mitZeitgrenze(saveTab(0, 0));

    expect(ergebnis).not.toBe(ZEITGRENZE);
    expect(ergebnis).toBe(true);
    expect(aufrufe.saveFileAs).toHaveLength(1);
    // Die Reihe ist danach frei: Ein weiteres Speichern läuft ebenfalls durch.
    bereichsWahl = 'cancel';
    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(false);
    expect(aufrufe.saveFile).toHaveLength(2);
  });
});

describe('Hintergrund-Speichern bei fehlendem Bereichs-Ordner (4T-003204)', () => {
  it('zeigt keinen Dialog, sondern den Hinweis `statusbar.areaMissing`, und der Reiter bleibt geändert', async () => {
    const tab = oeffneGeaendert();
    state.autoSave = true;

    await performAutoSave();

    expect(aufrufe.saveFile).toHaveLength(1);
    expect(aufrufe.saveFile[0].optionen).toMatchObject({ hintergrund: true });
    expect(aufrufe.showAreaMissing).toHaveLength(0);
    expect(aufrufe.showSaveError).toHaveLength(0);
    // Ohne geladenes Wörterbuch liefert `t` den Schlüssel; der Vergleich
    // trennt den Hinweis damit sicher von `statusbar.saveFailed`.
    expect(hinweis().textContent).toBe(t('statusbar.areaMissing'));
    expect(hinweis().textContent).not.toBe(t('statusbar.saveFailed'));
    expect(hinweis().classList.contains('error')).toBe(true);
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(GESPEICHERT);
  });
});
