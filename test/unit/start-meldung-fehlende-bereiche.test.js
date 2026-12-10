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

async function starte({ fehlenderBereich = true, sichtbar = false } = {}) {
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
    readAllDrafts: async () => [],
    removeDraftsByIds: async () => {},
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
