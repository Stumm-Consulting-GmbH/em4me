// @vitest-environment jsdom
// 4T-002875 (Epic 3E-000451), AK6, Auflage 1 der Steuerung: «Belegt» beim
// Speichern von Hand verliert nichts.
//
// Meldet der Hauptprozess beim Speichern «belegt» (`api.saveFile` antwortet
// `{ ok: false, reason: 'busy', code: 'busy' }`), ist nichts geschrieben. Belegt
// wird hier, dass der Reiter das auch so führt: `saveTab` liefert false, der
// Reiter bleibt geändert, sein gespeicherter Stand bleibt unverändert, die
// Statusleiste zeigt den Hinweis `save.writeBusy` als Fehler-Hinweis, und der
// Fehler-Dialog `api.showSaveError` kommt nicht. Danach fragen das Schließen
// des Reiters (`closeTab` über `bestaetigeAufgabeDesInhalts`) und das Beenden
// der Anwendung (Empfang von `window:requestClose` in app-broadcasts.js) weiter
// nach den ungespeicherten Änderungen. Der tragende Fall: Wählt der Anwender
// beim Beenden «Speichern» und meldet der Hauptprozess wieder «belegt», bricht
// das Beenden ab (`api.cancelWindowClose`), statt das Fenster zu schließen
// (`api.confirmClose`). Eine Gegenprobe mit gelungenem Speichern stellt sicher,
// dass die Fälle nicht aus fremdem Grund grün sind.
//
// Echte Module: save-export.js (`saveTab`, `schreibeReiter`,
// `meldeSpeicherFehlschlag`, `reiheSpeichern`), views.js (`showStatusbarHint`
// schreibt in das Element `#statusbar-hint` der API-Nachbildung), tabs.js
// (`closeTab`, `bestaetigeAufgabeDesInhalts`), app-broadcasts.js
// (`registerAppBroadcasts` samt Handler von `onWindowRequestClose`) und
// app-state.js. Nachgebildet ist allein der Hauptprozess über `window.api`
// (api-stub.js, ergänzt um die hier gebrauchten Kanäle). Ein Modul-Mock ist
// nicht nötig: Die Canvas-Einbettung, die save-export-stempel.test.js für den
// Einzel-Import von save-export.js nachbildet, lädt in der Import-Folge dieser
// Datei echt und ohne Fehler (beim Anlegen geprüft).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './api-stub.js';

// Spalten-Markup, so weit Aktivieren und Schließen es anfassen (Vorbild
// reiter-schliessen-aktivierung.test.js).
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

// Nachbildung des Hauptprozesses: jede Antwort steht in einer Variablen, jeder
// Aufruf wird aufgezeichnet.
const BELEGT = { ok: false, reason: 'busy', code: 'busy' };
let speicherAntwort;
let rueckfrageAntwort;
const aufrufe = {
  saveFile: [],
  showSaveError: [],
  confirmCloseDirty: [],
  cancelWindowClose: 0,
  confirmClose: 0,
};
let schliessAnfrage = null;

window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
// Die Spalten zeichnen beim Aktivieren neu; der Inhalt ist nicht Gegenstand.
window.api.renderMarkdown = () => '';
window.api.getFileTimes = async () => ({ birthtimeMs: 0 });
window.api.unwatchFile = async () => {};
window.api.clearIndexOverlay = async () => {};
window.api.saveDrafts = async () => {};
window.api.calendarGetConfig = async () => ({ ok: false });
window.api.saveFile = async (pfad, inhalt, optionen) => {
  aufrufe.saveFile.push({ pfad, inhalt, optionen });
  return typeof speicherAntwort === 'function' ? speicherAntwort(pfad) : speicherAntwort;
};
window.api.showSaveError = async (angabe) => {
  aufrufe.showSaveError.push(angabe);
};
window.api.confirmCloseDirty = async (angabe) => {
  aufrufe.confirmCloseDirty.push(angabe);
  return rueckfrageAntwort;
};
window.api.cancelWindowClose = () => {
  aufrufe.cancelWindowClose += 1;
};
window.api.confirmClose = () => {
  aufrufe.confirmClose += 1;
};
window.api.onWindowRequestClose = (handler) => {
  schliessAnfrage = handler;
};

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const { saveTab } = await import('../../../src/renderer/modules/views/save-export.js');
const { closeTab } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { registerAppBroadcasts } =
  await import('../../../src/renderer/modules/app/app-broadcasts.js');
const { t } = await import('../../../src/renderer/i18n.js');
// 4T-003400: der Empfänger der Meldung `file:renamed` (app-menu-bindings.js).
const { handleFileRenamed } = await import('../../../src/renderer/modules/views/file-actions.js');

registerAppBroadcasts({
  initDone: () => true,
  pendingExternalFiles: [],
  pendingAppendPayloads: [],
  setPendingLanguageChange: () => {},
  setPendingExtensionsChange: () => {},
});

const PFAD = 'C:\\Bereich\\Notizen\\Belegt.md';
const GESPEICHERT = '# Belegt\n\nAlter Stand.\n';
const GEAENDERT = '# Belegt\n\nNeuer Stand, noch nicht geschrieben.\n';

const hinweis = () => document.getElementById('statusbar-hint');

// Ein Reiter mit Pfad und ungespeicherter Änderung, aktiv in Spalte 0.
function oeffneGeaendert() {
  const tab = createTab(PFAD, GESPEICHERT, { viewMode: 'rendered' });
  tab.name = 'Belegt.md';
  tab.content = GEAENDERT;
  tab.dirty = true;
  state.panes.length = 1;
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  state.activePaneIndex = 0;
  return tab;
}

beforeEach(() => {
  speicherAntwort = BELEGT;
  rueckfrageAntwort = 'cancel';
  aufrufe.saveFile.length = 0;
  aufrufe.showSaveError.length = 0;
  aufrufe.confirmCloseDirty.length = 0;
  aufrufe.cancelWindowClose = 0;
  aufrufe.confirmClose = 0;
  hinweis().textContent = '';
  hinweis().className = '';
});

afterEach(async () => {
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

describe('Speichern von Hand bei «belegt» (4T-002875, AK6)', () => {
  it('saveTab liefert false, der Reiter bleibt geändert und die Statusleiste meldet «belegt»', async () => {
    const tab = oeffneGeaendert();

    expect(await saveTab(0, 0)).toBe(false);

    expect(aufrufe.saveFile).toHaveLength(1);
    expect(aufrufe.saveFile[0].pfad).toBe(PFAD);
    expect(aufrufe.saveFile[0].inhalt).toBe(GEAENDERT);
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(GESPEICHERT);
    expect(tab.content).toBe(GEAENDERT);
    expect(hinweis().textContent).toBe(t('save.writeBusy'));
    expect(hinweis().classList.contains('visible')).toBe(true);
    expect(hinweis().classList.contains('error')).toBe(true);
    expect(aufrufe.showSaveError).toHaveLength(0);
  });

  it('das Schließen des Reiters fragt danach nach den ungespeicherten Änderungen', async () => {
    const tab = oeffneGeaendert();
    expect(await saveTab(0, 0)).toBe(false);

    rueckfrageAntwort = 'cancel';
    expect(await closeTab(0, 0)).toBe(false);

    expect(aufrufe.confirmCloseDirty).toEqual([{ detail: PFAD }]);
    expect(state.panes[0].tabs).toEqual([tab]);
    expect(tab.dirty).toBe(true);
  });

  it('das Schließen des Reiters mit «Speichern» bricht bei erneutem «belegt» ab', async () => {
    const tab = oeffneGeaendert();
    expect(await saveTab(0, 0)).toBe(false);

    rueckfrageAntwort = 'save';
    expect(await closeTab(0, 0)).toBe(false);

    expect(aufrufe.saveFile).toHaveLength(2);
    expect(state.panes[0].tabs).toEqual([tab]);
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(GESPEICHERT);
  });

  it('das Beenden fragt danach nach den ungespeicherten Änderungen und bricht bei «Abbrechen» ab', async () => {
    oeffneGeaendert();
    expect(await saveTab(0, 0)).toBe(false);
    expect(typeof schliessAnfrage).toBe('function');

    rueckfrageAntwort = 'cancel';
    await schliessAnfrage();

    expect(aufrufe.confirmCloseDirty).toEqual([{ detail: PFAD }]);
    expect(aufrufe.cancelWindowClose).toBe(1);
    expect(aufrufe.confirmClose).toBe(0);
  });

  it('das Beenden mit «Speichern» bricht bei erneutem «belegt» ab und verliert nichts', async () => {
    const tab = oeffneGeaendert();
    expect(await saveTab(0, 0)).toBe(false);

    rueckfrageAntwort = 'save';
    await schliessAnfrage();

    expect(aufrufe.confirmCloseDirty).toEqual([{ detail: PFAD }]);
    expect(aufrufe.saveFile).toHaveLength(2);
    expect(aufrufe.cancelWindowClose).toBe(1);
    expect(aufrufe.confirmClose).toBe(0);
    expect(state.panes[0].tabs).toEqual([tab]);
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(GESPEICHERT);
    expect(aufrufe.showSaveError).toHaveLength(0);
  });
});

// 4T-003140 (Zweitblick Runde 1, Befund 1): Das Beenden schickt das Sichern der
// Entwürfe auch ohne Entwurf, damit der Hauptprozess die Vormerkung eines beim
// Start gescheiterten Aufräumens austragen kann. Am Stand davor ging bei leerer
// Liste nichts hinaus. Steht in dieser Prüfdatei, weil sie den Schließ-Haken von
// app-broadcasts.js schon ohne Oberfläche verdrahtet.
describe('Beenden schickt das Sichern der Entwürfe auch ohne Entwurf (4T-003140)', () => {
  let gesendet;
  let vorher;
  beforeEach(() => {
    gesendet = [];
    vorher = window.api.saveDrafts;
    window.api.saveDrafts = async (liste) => {
      gesendet.push(liste);
    };
  });
  afterEach(() => {
    window.api.saveDrafts = vorher;
  });

  it('ohne Entwurf geht eine leere Liste hinaus, und das Fenster schließt', async () => {
    await schliessAnfrage();
    expect(gesendet).toEqual([[]]);
    expect(aufrufe.confirmClose).toBe(1);
  });

  it('mit Entwurf geht er wie bisher hinaus', async () => {
    const tab = createTab(null, '', { viewMode: 'source' });
    tab.content = 'Entwurf';
    tab.dirty = true;
    state.panes[0].tabs = [tab];
    state.panes[0].activeIndex = 0;
    await schliessAnfrage();
    expect(gesendet).toHaveLength(1);
    expect(gesendet[0].map((e) => e.content)).toEqual(['Entwurf']);
    expect(aufrufe.confirmCloseDirty).toHaveLength(0);
  });

  it('bei abgeschalteter Einstellung geht eine leere Liste hinaus, kein Entwurf', async () => {
    const einstellung = window.api.getSetting;
    window.api.getSetting = async (name) => (name === 'keepUnsavedDrafts' ? false : undefined);
    try {
      const tab = createTab(null, '', { viewMode: 'source' });
      tab.content = 'Entwurf';
      state.panes[0].tabs = [tab];
      state.panes[0].activeIndex = 0;
      await schliessAnfrage();
      expect(gesendet).toEqual([[]]);
    } finally {
      window.api.getSetting = einstellung;
    }
  });
});

describe('Gegenprobe: gelungenes Speichern (4T-002875, AK6)', () => {
  it('nach { ok: true } ist der Reiter nicht mehr geändert, und das Beenden schließt ohne Rückfrage', async () => {
    const tab = oeffneGeaendert();
    speicherAntwort = { ok: true, path: PFAD };

    expect(await saveTab(0, 0)).toBe(true);

    expect(tab.dirty).toBe(false);
    expect(tab.originalContent).toBe(GEAENDERT);
    expect(hinweis().textContent).not.toBe(t('save.writeBusy'));
    expect(aufrufe.showSaveError).toHaveLength(0);

    await schliessAnfrage();
    expect(aufrufe.confirmCloseDirty).toHaveLength(0);
    expect(aufrufe.confirmClose).toBe(1);
    expect(aufrufe.cancelWindowClose).toBe(0);
  });
});

// 4T-003400 (Nachtrag Fehler-Release 2, Antwort 154 der Steuerung, Punkte 2
// und 3): Ein Workflow hat mit `append` eine Zeile in den ungespeicherten
// Stand dieses Fensters geschrieben und die Datei danach mit `move`
// verschoben. Der Hauptprozess speichert den fremden Stand nicht; dieses
// Fenster folgt der Datei über die Meldung `file:renamed` mit seinem
// ungespeicherten Stand. Dass der echte Schritt `move` die Datei auf der
// Platte bewegt und genau diese Meldung mit altem und neuem Pfad schickt,
// belegt test/unit/workflow-anhaengen-kopieren.test.js. Hier geprüft wird die
// andere Hälfte: der Empfänger der Meldung (`handleFileRenamed`, angebunden in
// app-menu-bindings.js über `api.onFileRenamed`) und danach das Speichern von
// Hand und das Schließen des Fensters mit «Speichern». Die Datei liegt echt
// in einem Temp-Ordner, und die Nachbildung von `api.saveFile` schreibt an
// genau den Pfad, den der Reiter schickt, wie der Hauptprozess
// (`src/main/ipc/files.js`, `speichere`, schreibt an `path.resolve(filePath)`).
// Schriebe der Reiter an den alten Ort, entstünde dort eine zweite Datei.
// Steht in dieser Prüfdatei, weil sie Speichern und Schließ-Haken schon ohne
// Oberfläche verdrahtet (wie der Block zu 4T-003140 oben).
describe('Nach «move» durch einen Workflow folgt der ungespeicherte Reiter der Datei (4T-003400)', () => {
  const PLATTE = '# Notiz\n\n- Eins\n';
  const UNGESPEICHERT = '# Notiz\n\n- Eins\n- Zwei\n- Neu\n';
  let wurzel;
  let alt;
  let neu;
  let vorher;

  beforeEach(() => {
    wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-move-anderes-fenster-'));
    alt = path.join(wurzel, 'Notiz.md');
    neu = path.join(wurzel, 'Archiv', 'Notiz.md');
    fs.writeFileSync(alt, PLATTE, 'utf8');
    vorher = window.api.saveFile;
    window.api.saveFile = async (pfad, inhalt, optionen) => {
      aufrufe.saveFile.push({ pfad, inhalt, optionen });
      fs.writeFileSync(path.resolve(pfad), inhalt, 'utf8');
      return { ok: true, path: pfad };
    };
  });

  afterEach(() => {
    window.api.saveFile = vorher;
    try {
      fs.rmSync(wurzel, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  });

  // Der Reiter hält den ungespeicherten Stand samt angehängter Zeile; danach
  // bewegt der Schritt die Datei auf der Platte und meldet es.
  async function verschobenNachAnhaengen() {
    const tab = createTab(alt, PLATTE, { viewMode: 'rendered' });
    tab.name = 'Notiz.md';
    tab.content = UNGESPEICHERT;
    tab.dirty = true;
    state.panes.length = 1;
    state.panes[0].tabs = [tab];
    state.panes[0].activeIndex = 0;
    state.activePaneIndex = 0;
    fs.mkdirSync(path.dirname(neu));
    fs.renameSync(alt, neu);
    await handleFileRenamed(alt, neu);
    return tab;
  }

  it('Speichern im Fenster schreibt nur an den neuen Ort, am alten entsteht keine Datei', async () => {
    const tab = await verschobenNachAnhaengen();
    // Der Reiter folgt der Datei und behält seinen ungespeicherten Stand.
    expect(tab.path).toBe(neu);
    expect(tab.dirty).toBe(true);
    expect(tab.content).toBe(UNGESPEICHERT);
    expect(fs.readFileSync(neu, 'utf8')).toBe(PLATTE);

    expect(await saveTab(0, 0)).toBe(true);

    expect(aufrufe.saveFile).toEqual([
      { pfad: neu, inhalt: UNGESPEICHERT, optionen: { expected: PLATTE, force: false } },
    ]);
    expect(fs.readFileSync(neu, 'utf8')).toBe(UNGESPEICHERT);
    expect(fs.existsSync(alt)).toBe(false);
    expect(fs.readdirSync(wurzel).sort()).toEqual(['Archiv']);
    expect(tab.dirty).toBe(false);
  });

  it('Schließen des Fensters fragt nach den Änderungen, und «Speichern» schreibt an den neuen Ort', async () => {
    const tab = await verschobenNachAnhaengen();
    rueckfrageAntwort = 'save';

    await schliessAnfrage();

    expect(aufrufe.confirmCloseDirty).toEqual([{ detail: neu }]);
    expect(aufrufe.saveFile.map((a) => a.pfad)).toEqual([neu]);
    expect(fs.readFileSync(neu, 'utf8')).toBe(UNGESPEICHERT);
    expect(fs.existsSync(alt)).toBe(false);
    expect(fs.readdirSync(wurzel).sort()).toEqual(['Archiv']);
    expect(aufrufe.confirmClose).toBe(1);
    expect(aufrufe.cancelWindowClose).toBe(0);
    expect(tab.dirty).toBe(false);
  });
});

// 4T-003401 (Antwort 209 der Steuerung vom 2026-12-23, Punkt 2): Weist der
// Schutz der Definition das Speichern ab, etwa in einem Unterordner eines
// anderen offenen Bereichs ohne «Definition ändern», antwortet der Kanal mit
// dem Satz der Abweisung (`bausteinAntwort` in `ipc/files-speichern.js`). Der
// Reiter bleibt geändert, nichts geht verloren, und der Fehler-Dialog nennt
// den Grund.
describe('Speichern von Hand, vom Schutz der Definition abgewiesen (4T-003401)', () => {
  it('saveTab liefert false, der Reiter bleibt geändert, der Dialog nennt den Grund', async () => {
    const satz = 'Die Definition der Tabelle «Archiv» darf Ihre Rolle nicht ändern.';
    speicherAntwort = { ok: false, code: 'defineNichtErlaubt', error: satz, satz };
    const tab = oeffneGeaendert();

    expect(await saveTab(0, 0)).toBe(false);

    expect(aufrufe.saveFile).toHaveLength(1);
    expect(tab.dirty).toBe(true);
    expect(tab.content).toBe(GEAENDERT);
    expect(tab.originalContent).toBe(GESPEICHERT);
    expect(aufrufe.showSaveError).toHaveLength(1);
    expect(aufrufe.showSaveError[0].satz).toBe(satz);
  });
});
