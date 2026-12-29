// @vitest-environment jsdom
// 4T-003504: Speichern im Anzeige-Prozess, wenn die Sicherung vor dem
// Überschreiben nicht gelingt.
//
// Antwortet der Hauptprozess beim Speichern mit `reason: 'sicherung'`, ist
// nichts geschrieben. Belegt wird hier:
// - Speichern von Hand zeigt den Dialog «Sicherung nicht möglich»
//   (`api.showBackupFailed`) mit Grund und der Angabe, ob eine fremde Fassung
//   verloren ginge, nie den Fehler-Dialog.
// - «Abbrechen»: Ergebnis false, der Reiter bleibt geändert.
// - «Ohne Sicherung speichern»: derselbe Schreib-Aufruf noch einmal mit
//   `ohneSicherung`; nach «Eigene Version behalten» gegen den Stand, den der
//   Konflikt-Dialog gezeigt hat. Liegt inzwischen ein anderer fremder Stand
//   vor, fragt der Konflikt-Dialog erneut: Die Antwort gilt nie
//   stillschweigend für einen anderen Stand.
// - «Speichern unter…»: der Datei-Dialog, nach der Freigabe der Speicher-Reihe.
// - «Speichern unter» auf eine Datei des eigenen geteilten Dokuments führt zu
//   denselben Dialogen; kein innerer Ausgang dringt als Ergebnis nach außen
//   (auch nicht bei fehlendem Bereichs-Ordner).
// - Hintergrund-Speichern: kein Dialog, der Reiter bleibt geändert, der
//   Hinweis mit dem Grund erscheint einmal je Reiter, bis wieder gespeichert ist.
//
// Echte Module: save-export.js, speicher-fehler.js, views.js, tabs.js und
// app-state.js. Nachgebildet ist allein der Hauptprozess über `window.api`
// (Vorbild speichern-bereich-verschwunden-reiter.test.js).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';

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

// Nachbildung des Hauptprozesses: Die Antworten des Speicherns stehen als
// Folge, der letzte Eintrag gilt für jeden weiteren Aufruf.
const SICHERUNG = { ok: false, reason: 'sicherung', grund: 'gesperrt', fremd: false };
const SICHERUNG_FREMD = { ...SICHERUNG, grund: 'defekt', fremd: true };
const FEHLT = { ok: false, code: 'bereichFehlt', error: 'bereichFehlt' };
const EIGENES_ZIEL = { ok: false, eigenesZiel: true, reason: 'sicherung' };
let speicherAntworten;
let speicherUnterAntworten;
let sicherungsWahl;
let bereichsWahl;
const aufrufe = {
  saveFile: [],
  saveFileAs: [],
  showSaveError: [],
  showAreaMissing: [],
  showBackupFailed: [],
  confirmConflict: [],
};
const aus = (folge, nummer) => folge[Math.min(nummer, folge.length) - 1];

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
  return aus(speicherAntworten, aufrufe.saveFile.length);
};
window.api.saveFileAs = async (vorschlag, inhalt) => {
  aufrufe.saveFileAs.push({ vorschlag, inhalt });
  return aus(speicherUnterAntworten, aufrufe.saveFileAs.length);
};
window.api.showSaveError = async (angabe) => {
  aufrufe.showSaveError.push(angabe);
};
window.api.showAreaMissing = async (angabe) => {
  aufrufe.showAreaMissing.push(angabe);
  return bereichsWahl;
};
window.api.showBackupFailed = async (angabe) => {
  aufrufe.showBackupFailed.push(angabe);
  return aus(sicherungsWahl, aufrufe.showBackupFailed.length);
};
window.api.confirmConflict = async (angabe) => {
  aufrufe.confirmConflict.push(angabe);
  return 'keepOurs';
};
// Schließen von Reiter und Fenster: Die Rückfrage wird mit «Speichern» beantwortet.
window.api.confirmCloseDirty = async () => 'save';
const fenster = { geschlossen: 0, abgebrochen: 0, anfrage: null };
window.api.onWindowRequestClose = (handler) => {
  fenster.anfrage = handler;
};
window.api.confirmClose = () => {
  fenster.geschlossen++;
};
window.api.cancelWindowClose = () => {
  fenster.abgebrochen++;
};

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const { saveTab, saveTabAs } = await import('../../../src/renderer/modules/views/save-export.js');
const { performAutoSave, zeigeBegleitdateiHinweis } =
  await import('../../../src/renderer/modules/views/views.js');
const { closeTab } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { t } = await import('../../../src/renderer/i18n.js');
const { registerAppBroadcasts } =
  await import('../../../src/renderer/modules/app/app-broadcasts.js');

registerAppBroadcasts({
  initDone: () => true,
  pendingExternalFiles: [],
  pendingAppendPayloads: [],
  setPendingLanguageChange: () => {},
  setPendingExtensionsChange: () => {},
});

const PFAD = 'C:\\Bereich\\Notizen\\Weg.md';
const NEU = 'C:\\Gerettet\\Weg.md';
const GESPEICHERT = '# Weg\n\nAlter Stand.\n';
const GEAENDERT = '# Weg\n\nNeuer Stand, noch nicht geschrieben.\n';
const FREMD = '# Weg\n\nFremder Stand.\n';
const FREMD_2 = '# Weg\n\nNoch ein fremder Stand.\n';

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
  speicherAntworten = [SICHERUNG];
  speicherUnterAntworten = [{ ok: false, canceled: true }];
  sicherungsWahl = ['cancel'];
  bereichsWahl = 'cancel';
  fenster.geschlossen = 0;
  fenster.abgebrochen = 0;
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

describe('Speichern von Hand, die Sicherung gelingt nicht (4T-003504)', () => {
  it('«Abbrechen»: Ergebnis false, der Reiter bleibt geändert, kein Fehler-Dialog', async () => {
    const tab = oeffneGeaendert();

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(false);

    expect(aufrufe.showBackupFailed).toEqual([{ pfad: PFAD, grund: 'gesperrt', fremd: false }]);
    expect(aufrufe.showSaveError).toEqual([]);
    expect(aufrufe.saveFile).toHaveLength(1);
    expect(tab.dirty).toBe(true);
    expect(tab.content).toBe(GEAENDERT);
    expect(tab.originalContent).toBe(GESPEICHERT);
  });

  it('«Ohne Sicherung speichern»: derselbe Aufruf noch einmal mit `ohneSicherung`, danach gespeichert', async () => {
    const tab = oeffneGeaendert();
    speicherAntworten = [SICHERUNG, { ok: true }];
    sicherungsWahl = ['ohne'];

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(true);

    expect(aufrufe.saveFile).toHaveLength(2);
    expect(aufrufe.saveFile[0].optionen).toEqual({ expected: GESPEICHERT, force: false });
    expect(aufrufe.saveFile[1].inhalt).toBe(GEAENDERT);
    expect(aufrufe.saveFile[1].optionen).toEqual({
      expected: GESPEICHERT,
      force: false,
      ohneSicherung: true,
    });
    expect(aufrufe.showBackupFailed).toHaveLength(1);
    expect(aufrufe.showSaveError).toEqual([]);
    expect(tab.dirty).toBe(false);
    expect(tab.originalContent).toBe(GEAENDERT);
  });

  it('«Ohne Sicherung speichern» bei weiter fehlender Sicherung fragt erneut', async () => {
    const tab = oeffneGeaendert();
    sicherungsWahl = ['ohne', 'cancel'];

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(false);

    expect(aufrufe.showBackupFailed).toHaveLength(2);
    expect(aufrufe.saveFile).toHaveLength(2);
    expect(tab.dirty).toBe(true);
  });

  it('«Speichern unter…» öffnet den Datei-Dialog und endet; ein Abbruch dort lässt den Reiter geändert', async () => {
    const tab = oeffneGeaendert();
    sicherungsWahl = ['saveAs'];

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(false);

    expect(aufrufe.saveFileAs).toHaveLength(1);
    expect(aufrufe.saveFileAs[0].inhalt).toBe(GEAENDERT);
    expect(aufrufe.saveFile).toHaveLength(1);
    expect(aufrufe.showSaveError).toEqual([]);
    expect(tab.dirty).toBe(true);
  });

  it('«Speichern unter…» mit gelungenem Schreiben: Ergebnis true', async () => {
    oeffneGeaendert();
    sicherungsWahl = ['saveAs'];
    speicherUnterAntworten = [{ ok: true, path: NEU, ausserhalbBereich: true }];

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(true);
    expect(aufrufe.saveFileAs).toHaveLength(1);
  });
});

describe('Nach «Eigene Version behalten» gelingt die Sicherung nicht (4T-003504)', () => {
  const KONFLIKT = { ok: false, reason: 'conflict', vorgefunden: FREMD };

  it('Der Dialog nennt den Verlust der fremden Fassung; «Abbrechen» schreibt nicht', async () => {
    const tab = oeffneGeaendert();
    speicherAntworten = [KONFLIKT, SICHERUNG_FREMD];

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(false);

    expect(aufrufe.confirmConflict).toHaveLength(1);
    expect(aufrufe.showBackupFailed).toEqual([{ pfad: PFAD, grund: 'defekt', fremd: true }]);
    expect(aufrufe.saveFile).toHaveLength(2);
    expect(aufrufe.showSaveError).toEqual([]);
    expect(tab.dirty).toBe(true);
  });

  it('«Ohne Sicherung speichern» schreibt gegen den gezeigten fremden Stand', async () => {
    const tab = oeffneGeaendert();
    speicherAntworten = [KONFLIKT, SICHERUNG_FREMD, { ok: true }];
    sicherungsWahl = ['ohne'];

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(true);

    expect(aufrufe.saveFile).toHaveLength(3);
    expect(aufrufe.saveFile[1].optionen).toEqual({ expected: FREMD, force: true });
    expect(aufrufe.saveFile[2].optionen).toEqual({
      expected: FREMD,
      force: true,
      ohneSicherung: true,
    });
    expect(tab.dirty).toBe(false);
  });

  it('Ein anderer fremder Stand nach «Ohne Sicherung speichern» fragt den Konflikt-Dialog erneut', async () => {
    oeffneGeaendert();
    speicherAntworten = [
      KONFLIKT,
      SICHERUNG_FREMD,
      { ok: false, reason: 'conflict', vorgefunden: FREMD_2 },
      { ok: true, gesichert: true },
    ];
    sicherungsWahl = ['ohne'];

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(true);

    expect(aufrufe.confirmConflict).toEqual([
      { detail: PFAD, erneut: false },
      { detail: PFAD, erneut: true },
    ]);
    // Die Antwort «ohne Sicherung» gilt nicht für den neuen fremden Stand.
    expect(aufrufe.saveFile[3].optionen).toEqual({ expected: FREMD_2, force: true });
    expect(aufrufe.showBackupFailed).toHaveLength(1);
  });

  it('Im Nachlade-Dialog vorentschieden: «Ohne Sicherung speichern» schreibt gegen den entschiedenen Stand', async () => {
    const tab = oeffneGeaendert();
    tab.foreignOverride = FREMD;
    speicherAntworten = [SICHERUNG_FREMD, { ok: true }];
    sicherungsWahl = ['ohne'];

    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(true);

    expect(aufrufe.confirmConflict).toEqual([]);
    expect(aufrufe.saveFile[1].optionen).toEqual({
      expected: FREMD,
      force: true,
      ohneSicherung: true,
    });
  });
});

describe('«Speichern unter» auf eine Datei des eigenen Dokuments (4T-003504)', () => {
  it('Gelingt die Sicherung nicht, kommt derselbe Dialog; «Abbrechen» ergibt false', async () => {
    const tab = oeffneGeaendert();
    speicherUnterAntworten = [EIGENES_ZIEL];

    expect(await mitZeitgrenze(saveTabAs(0, 0))).toBe(false);

    expect(aufrufe.showBackupFailed).toHaveLength(1);
    expect(aufrufe.showSaveError).toEqual([]);
    expect(tab.dirty).toBe(true);
  });

  it('«Speichern unter…» im Dialog öffnet den Datei-Dialog erneut; das Ergebnis ist ein Ja oder Nein', async () => {
    oeffneGeaendert();
    speicherUnterAntworten = [EIGENES_ZIEL, { ok: false, canceled: true }];
    sicherungsWahl = ['saveAs'];

    expect(await mitZeitgrenze(saveTabAs(0, 0))).toBe(false);

    expect(aufrufe.saveFileAs).toHaveLength(2);
    expect(aufrufe.showBackupFailed).toHaveLength(1);
  });

  it('Fehlt der Ordner des Bereichs, kommt der Dialog dazu; das Ergebnis ist ein Ja oder Nein', async () => {
    oeffneGeaendert();
    speicherUnterAntworten = [{ ok: false, eigenesZiel: true, reason: 'conflict' }];
    speicherAntworten = [FEHLT];

    expect(await mitZeitgrenze(saveTabAs(0, 0))).toBe(false);

    expect(aufrufe.showAreaMissing).toEqual([{ pfad: PFAD }]);
    expect(aufrufe.showSaveError).toEqual([]);
  });
});

describe('Schließen mit «Speichern», die Sicherung gelingt nicht (4T-003504)', () => {
  const erwarteOffen = (tab) => {
    expect(state.panes[0].tabs).toEqual([tab]);
    expect(tab.dirty).toBe(true);
    expect(tab.content).toBe(GEAENDERT);
  };

  it('Reiter: «Abbrechen» im Dialog lässt ihn offen und geändert', async () => {
    const tab = oeffneGeaendert();
    expect(await mitZeitgrenze(closeTab(0, 0))).not.toBe(ZEITGRENZE);
    expect(aufrufe.showBackupFailed).toHaveLength(1);
    erwarteOffen(tab);
  });

  it('Reiter: «Ohne Sicherung speichern» speichert und schließt', async () => {
    oeffneGeaendert();
    speicherAntworten = [SICHERUNG, { ok: true, path: PFAD }];
    sicherungsWahl = ['ohne'];
    expect(await mitZeitgrenze(closeTab(0, 0))).not.toBe(ZEITGRENZE);
    expect(aufrufe.saveFile).toHaveLength(2);
    expect(state.panes[0].tabs).toEqual([]);
  });

  it('Fenster: «Abbrechen» im Dialog bricht das Schließen ab', async () => {
    const tab = oeffneGeaendert();
    expect(await mitZeitgrenze(fenster.anfrage())).not.toBe(ZEITGRENZE);
    expect(aufrufe.showBackupFailed).toHaveLength(1);
    expect(fenster).toMatchObject({ geschlossen: 0, abgebrochen: 1 });
    erwarteOffen(tab);
  });

  it('Fenster: «Speichern unter…» und Abbruch im Datei-Dialog bricht das Schließen ab', async () => {
    const tab = oeffneGeaendert();
    sicherungsWahl = ['saveAs'];
    expect(await mitZeitgrenze(fenster.anfrage())).not.toBe(ZEITGRENZE);
    expect(aufrufe.saveFileAs).toHaveLength(1);
    expect(fenster).toMatchObject({ geschlossen: 0, abgebrochen: 1 });
    erwarteOffen(tab);
  });

  it('Fenster: «Ohne Sicherung speichern» speichert und schließt', async () => {
    oeffneGeaendert();
    speicherAntworten = [SICHERUNG, { ok: true, path: PFAD }];
    sicherungsWahl = ['ohne'];
    expect(await mitZeitgrenze(fenster.anfrage())).not.toBe(ZEITGRENZE);
    expect(aufrufe.saveFile).toHaveLength(2);
    expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 0 });
  });
});

describe('Hintergrund-Speichern, die Sicherung gelingt nicht (4T-003504)', () => {
  it('Kein Dialog, der Reiter bleibt geändert, der Hinweis nennt den Grund', async () => {
    const tab = oeffneGeaendert();
    state.autoSave = true;

    await performAutoSave();

    expect(aufrufe.showBackupFailed).toEqual([]);
    expect(aufrufe.showSaveError).toEqual([]);
    expect(aufrufe.saveFile).toHaveLength(1);
    expect(aufrufe.saveFile[0].optionen.hintergrund).toBe(true);
    expect(aufrufe.saveFile[0].optionen.ohneSicherung).toBeUndefined();
    expect(tab.dirty).toBe(true);
    expect(hinweis().textContent).toBe(t('statusbar.backupFailed.gesperrt'));
  });

  it('Der Hinweis kommt einmal je Reiter; versucht wird weiter', async () => {
    oeffneGeaendert();
    state.autoSave = true;
    await performAutoSave();
    hinweis().textContent = '';

    await performAutoSave();

    expect(aufrufe.saveFile).toHaveLength(2);
    expect(hinweis().textContent).toBe('');
    expect(aufrufe.showBackupFailed).toEqual([]);
  });

  it('Nach einem gelungenen Speichern von Hand meldet ein neuer Fehlschlag wieder', async () => {
    const tab = oeffneGeaendert();
    state.autoSave = true;
    await performAutoSave();
    speicherAntworten = [SICHERUNG, { ok: true }, SICHERUNG];
    expect(await mitZeitgrenze(saveTab(0, 0))).toBe(true);
    tab.content = `${GEAENDERT}Mehr.\n`;
    tab.dirty = true;
    hinweis().textContent = '';

    await performAutoSave();

    expect(hinweis().textContent).toBe(t('statusbar.backupFailed.gesperrt'));
  });

  // Zweitblick, Befund 1: Gemeldet gilt ein Reiter erst, wenn der Hinweis zu sehen war.
  function oeffneZweiten() {
    const tab = createTab('C:\\Bereich\\Notizen\\Zwei.md', GESPEICHERT, { viewMode: 'rendered' });
    tab.content = GEAENDERT;
    tab.dirty = true;
    state.panes[0].tabs.push(tab);
    return tab;
  }

  it.each([
    ['einen Konflikt', { ok: false, reason: 'conflict' }, 'statusbar.saveConflict'],
    ['eine offene Teilung', { ok: false, reason: 'splitPending' }, 'statusbar.splitPending'],
  ])(
    'Meldet ein anderer Reiter %s, kommt der Hinweis im nächsten Durchlauf',
    async (_, antwort, satz) => {
      oeffneGeaendert();
      oeffneZweiten();
      state.autoSave = true;
      speicherAntworten = [SICHERUNG, antwort, SICHERUNG];
      await performAutoSave();
      expect(hinweis().textContent).toBe(t(satz));

      await performAutoSave();
      expect(hinweis().textContent).toBe(t('statusbar.backupFailed.gesperrt'));
    },
  );

  it('Fehlt einem anderen Reiter dauerhaft der Bereichs-Ordner, erscheint der Hinweis trotzdem', async () => {
    oeffneGeaendert();
    oeffneZweiten();
    state.autoSave = true;
    speicherAntworten = [SICHERUNG, FEHLT, SICHERUNG, FEHLT];
    await performAutoSave();
    expect(hinweis().textContent).toBe(t('statusbar.backupFailed.gesperrt'));

    await performAutoSave();
    expect(hinweis().textContent).toBe(t('statusbar.areaMissing'));
  });

  it('Zwei Reiter mit verschiedenem Grund: der allgemeine Satz, danach keine Wiederholung', async () => {
    oeffneGeaendert();
    oeffneZweiten();
    state.autoSave = true;
    speicherAntworten = [SICHERUNG, SICHERUNG_FREMD, SICHERUNG, SICHERUNG_FREMD];
    await performAutoSave();
    expect(hinweis().textContent).toBe(t('statusbar.backupFailed.sonstig'));
    hinweis().textContent = '';

    await performAutoSave();
    expect(hinweis().textContent).toBe('');
  });

  it('Bekommt der Reiter einen anderen Pfad, meldet ein Fehlschlag dort wieder', async () => {
    const tab = oeffneGeaendert();
    state.autoSave = true;
    await performAutoSave();
    tab.path = NEU;
    hinweis().textContent = '';

    await performAutoSave();
    expect(hinweis().textContent).toBe(t('statusbar.backupFailed.gesperrt'));
  });

  it('Verdrängt eine andere Meldung den Satz mit dem Ausweg, kommt er im nächsten Durchlauf wieder', async () => {
    oeffneGeaendert();
    state.autoSave = true;
    speicherAntworten = [SICHERUNG];
    await performAutoSave();
    zeigeBegleitdateiHinweis({ grund: 'defekt' });
    expect(hinweis().textContent).toBe(t('history.defectHint.defekt'));

    await performAutoSave();
    expect(hinweis().textContent).toBe(t('statusbar.backupFailed.gesperrt'));
  });

  it.each([3000, 8000])(
    'Speichert ein anderer Reiter alle %i ms weiter, kommt der Hinweis genau einmal',
    async (abstand) => {
      vi.useFakeTimers();
      try {
        oeffneGeaendert();
        const zwei = oeffneZweiten();
        state.autoSave = true;
        const durchlaeufe = 8;
        speicherAntworten = Array(durchlaeufe)
          .fill([SICHERUNG, { ok: true }])
          .flat();
        const gezeigt = [];
        const sieh = () => {
          const satz = hinweis().textContent;
          if (gezeigt.at(-1) !== satz) gezeigt.push(satz);
        };
        for (let i = 0; i < durchlaeufe; i++) {
          zwei.content = `${GEAENDERT}Zeile ${i}.\n`;
          zwei.dirty = true;
          await performAutoSave();
          sieh();
          await vi.advanceTimersByTimeAsync(abstand);
          sieh();
        }
        expect(aufrufe.saveFile).toHaveLength(2 * durchlaeufe);
        expect(gezeigt).toEqual([t('statusbar.backupFailed.gesperrt'), t('statusbar.saved')]);
      } finally {
        await vi.runAllTimersAsync();
        vi.useRealTimers();
      }
    },
  );

  it('Ein unbekannter Grund bekommt den allgemeinen Satz', async () => {
    oeffneGeaendert();
    state.autoSave = true;
    speicherAntworten = [{ ...SICHERUNG, grund: '../x' }];

    await performAutoSave();

    expect(hinweis().textContent).toBe(t('statusbar.backupFailed.sonstig'));
  });
});
