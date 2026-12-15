// 4T-003023 (Bündel 3E-000462, Story 4S-000022 AK5): Die Meldung «Bereich
// nicht gefunden» beim Start erscheint vor dem Hauptfenster und gehört zu ihm.
//
// Befund aus der Abnahme: Die Sammel-Meldung der fehlenden Bereichs-Ordner lag
// nach dem Start hinter dem Hauptfenster. Ursache: startup.js rief
// dialog.showMessageBox ohne Eltern-Fenster auf, und zwar bevor das Fenster
// sichtbar war (window-manager.js zeigt es erst bei ready-to-show).
//
// Der Prüffall fährt den echten Start-Ablauf (createStartup → starteApp) mit
// einer gespeicherten Sitzung, deren Bereichs-Ordner fehlt. Ersetzt werden nur
// Electron und die Module mit Wirkung nach außen (Einstellungs-Speicher,
// Netzlaufwerke, Such-, Kennzahlen- und Lese-Positions-Ablage). Der Zugang ist
// der CJS-Modul-Zwischenspeicher, wie in test/unit/canvas-menü-ort.test.js:
// vi.mock greift auf ein require() innerhalb eines CJS-Moduls nicht.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const cjs = createRequire(import.meta.url);

function ersetze(modul, exports) {
  const pfad = cjs.resolve(modul);
  cjs.cache[pfad] = { id: pfad, filename: pfad, loaded: true, exports };
}

const dialog = { showMessageBox: vi.fn(async () => ({ response: 0 })) };
ersetze('electron', {
  app: { getPath: () => os.tmpdir(), getLocale: () => 'de-DE' },
  dialog,
  nativeTheme: {},
  Menu: { buildFromTemplate: (vorlage) => vorlage },
});

let gespeichert = new Map();
const store = {
  get: (k) => gespeichert.get(k),
  set: () => {},
};
ersetze('../../src/main/app/settings-store.js', {
  loadStore: async () => ({ store, workspaces: [] }),
});
ersetze('../../src/main/documents/network-paths.js', { ermittleNetzLaufwerke: () => {} });
ersetze('../../src/main/area/area-search.js', { konfiguriereBereichsSuche: () => {} });
ersetze('../../src/main/memory/memory-stats.js', { konfiguriereMemoryStats: () => {} });
ersetze('../../src/main/lese-positionen.js', { konfiguriere: () => {} });

const { createStartup } = cjs('../../src/main/app/startup.js');

// Ein Ordner, den es nicht gibt: Der Start meldet ihn als fehlenden Bereich.
const FEHLT = path.join(os.tmpdir(), 'em4me-4T-003023-bereich-gibt-es-nicht');

/** Fenster-Ersatz: sichtbar erst mit dem Ereignis «show», wie im Programm. */
function neuesFenster(sichtbar) {
  const win = new EventEmitter();
  let zu = false;
  win.isVisible = () => sichtbar;
  win.isDestroyed = () => zu;
  win.zeige = () => {
    sichtbar = true;
    win.emit('show');
  };
  win.schliesse = () => {
    zu = true;
    win.emit('closed');
  };
  return win;
}

// 4T-003140: `entwuerfe` und `entferneEntwuerfe` ersetzen das Lesen und das
// Aufräumen der Entwürfe; ohne Angabe bleibt es beim leeren Zwischenspeicher.
async function starte({
  fehlenderBereich = true,
  sichtbar = false,
  entwuerfe = [],
  entferneEntwuerfe = async () => {},
} = {}) {
  gespeichert = new Map([
    ['restoreSession', true],
    ['language', 'de'],
    ['apps', fehlenderBereich ? [{ area: { rootPath: FEHLT }, windows: [{ panes: [] }] }] : []],
  ]);
  const windows = new Map();
  const fenster = [];
  let naechsteId = 1;
  const { starteApp } = createStartup({
    getStore: () => store,
    setStore: () => {},
    registerIpc: () => {},
    isMarkdownPath: () => false,
    appRegistry: { createApp: () => 1, setWorkspace: () => {} },
    windows,
    inDenVordergrund: () => {},
    getActiveNonAreaWindow: () => null,
    createWindow: () => {
      const win = neuesFenster(sichtbar);
      windows.set(naechsteId++, win);
      fenster.push(win);
      return win;
    },
    workspacesState: [],
    setWorkspacesState: () => {},
    utcNowSeconds: () => 0,
    startAreaWatcher: () => {},
    openBookApp: () => {},
    restoreBookForApp: async () => {},
    openShelfApp: () => {},
    restoreShelfForApp: async () => {},
    resolveAreaStartPage: async () => null,
    readAllDrafts: async () => entwuerfe,
    removeDraftsByIds: entferneEntwuerfe,
    draftsToPayload: () => [],
    reminderChecker: { start: () => {} },
    alarmChecker: { start: () => {} },
    timerChecker: { start: () => {} },
    workflowScheduleChecker: { start: () => {} },
    portablerBetrieb: { portabel: false, datenOrdner: null, beschreibbar: null },
  });
  await starteApp();
  return fenster;
}

beforeEach(() => {
  dialog.showMessageBox.mockClear();
});

describe('Meldung «Bereich nicht gefunden» beim Start (4T-003023)', () => {
  it('erscheint erst, wenn das Hauptfenster sichtbar ist, und gehört zu ihm', async () => {
    const fenster = await starte();
    expect(fenster).toHaveLength(1);
    expect(dialog.showMessageBox).not.toHaveBeenCalled();

    fenster[0].zeige();
    expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
    const [eltern, optionen] = dialog.showMessageBox.mock.calls[0];
    expect(eltern).toBe(fenster[0]);
    expect(optionen.type).toBe('warning');
    expect(optionen.detail).toBe(path.resolve(FEHLT));
  });

  it('gehört sofort zum Hauptfenster, wenn es schon sichtbar ist', async () => {
    const fenster = await starte({ sichtbar: true });
    expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
    expect(dialog.showMessageBox.mock.calls[0][0]).toBe(fenster[0]);
  });

  it('geht nicht verloren, wenn sich das Fenster vorher schließt', async () => {
    const fenster = await starte();
    fenster[0].schliesse();
    expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
    expect(dialog.showMessageBox.mock.calls[0][0].type).toBe('warning');
    // Kein zweites Mal, auch wenn danach noch ein Anzeige-Ereignis käme.
    fenster[0].emit('show');
    expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
  });

  it('bleibt aus, wenn kein Bereich fehlt', async () => {
    const fenster = await starte({ fehlenderBereich: false });
    fenster[0].zeige();
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
  });
});

// 4T-003140 (Bündel 3E-000488, Story 4S-000024 AK2 und AK8): Scheitert beim
// Start das Aufräumen der übergebenen Entwürfe, läuft der Start-Ablauf trotzdem
// zu Ende. Vorher lehnte starteApp ab, die Ablehnung erreichte die Auffang-Ebene
// in main.js, und die beendete das Programm. Dass das Fenster entsteht, belegt
// das allein nicht: Es entsteht schon vor dem Aufräumen. Der Nachweis ist die
// erfüllte Rückgabe von starteApp samt dem Eintrag im Protokoll.
describe('Start bei gescheitertem Aufräumen der Entwürfe (4T-003140)', () => {
  const ENTWURF = {
    id: 'entwurf-1',
    area: null,
    workspaceId: null,
    appKey: null,
    content: 'nie gespeichert',
    tabSettings: {},
    order: 0,
  };

  it('läuft zu Ende und protokolliert den Fehler', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fehler = new Error('Verzeichnis der Entwürfe nicht geschrieben: busy');
    const entferne = vi.fn(async () => {
      throw fehler;
    });
    try {
      const fenster = await starte({
        fehlenderBereich: false,
        entwuerfe: [ENTWURF],
        entferneEntwuerfe: entferne,
      });
      expect(fenster).toHaveLength(1);
      expect(entferne).toHaveBeenCalledWith([ENTWURF.id]);
      expect(warnung).toHaveBeenCalledTimes(1);
      expect(warnung.mock.calls[0][1]).toBe(fehler);
    } finally {
      warnung.mockRestore();
    }
  });

  it('protokolliert nichts, wenn das Aufräumen gelingt', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const entferne = vi.fn(async () => {});
    try {
      await starte({ fehlenderBereich: false, entwuerfe: [ENTWURF], entferneEntwuerfe: entferne });
      expect(entferne).toHaveBeenCalledWith([ENTWURF.id]);
      expect(warnung).not.toHaveBeenCalled();
    } finally {
      warnung.mockRestore();
    }
  });
});
