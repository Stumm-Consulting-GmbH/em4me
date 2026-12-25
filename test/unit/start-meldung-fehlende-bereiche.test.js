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
import { fileURLToPath } from 'node:url';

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
const { createWindowPersistence } = cjs('../../src/main/window-persistence.js');

// Ein Ordner, den es nicht gibt: Der Start meldet ihn als fehlenden Bereich.
const FEHLT = path.join(os.tmpdir(), 'em4me-4T-003023-bereich-gibt-es-nicht');
// Und einer, den es sicher gibt: der Ordner dieser Prüfdatei.
const VORHANDEN = path.dirname(fileURLToPath(import.meta.url));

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
// 4T-003187: `apps`, `workspaces` und `restoreSession` geben eine eigene
// gespeicherte Sitzung vor; jedes Fenster trägt in `bestellt`, womit der
// Start-Ablauf es bei createWindow bestellt hat.
async function starte({
  fehlenderBereich = true,
  sichtbar = false,
  entwuerfe = [],
  entferneEntwuerfe = async () => {},
  apps = null,
  workspaces = [],
  restoreSession = true,
} = {}) {
  const vorgabe = fehlenderBereich ? [{ area: { rootPath: FEHLT }, windows: [{ panes: [] }] }] : [];
  gespeichert = new Map([
    ['restoreSession', restoreSession],
    ['language', 'de'],
    ['apps', apps || vorgabe],
  ]);
  const windows = new Map();
  const fenster = [];
  const bereiche = new Map();
  let naechsteId = 1;
  let naechsteApp = 1;
  const { starteApp } = createStartup({
    getStore: () => store,
    setStore: () => {},
    registerIpc: () => {},
    isMarkdownPath: () => false,
    appRegistry: {
      createApp: (area) => {
        bereiche.set(naechsteApp, area);
        return naechsteApp++;
      },
      setWorkspace: () => {},
    },
    windows,
    inDenVordergrund: () => {},
    getActiveNonAreaWindow: () => null,
    createWindow: (optionen = {}) => {
      const win = neuesFenster(sichtbar);
      win.bestellt = {
        bounds: optionen.bounds,
        maximized: optionen.maximized,
        reiter: optionen.initialPanes,
        bereich: bereiche.get(optionen.appId) ?? null,
        entwuerfe: optionen.initialDrafts,
      };
      windows.set(naechsteId++, win);
      fenster.push(win);
      return win;
    },
    workspacesState: workspaces,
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
    draftsToPayload: (liste) => liste.map((e) => e.id),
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

// 4T-003187 (Bündel 3E-000492, Story 4S-000020 AK10): Wird ein gespeichertes
// Fenster nicht hergestellt, weil sein Bereichs-Ordner fehlt, öffnet das
// Fenster an seiner Stelle in Lage, Größe und Maximiert-Zustand des ersten
// nicht hergestellten Fensters. Das gilt für das leere Ersatz-Fenster und für
// das Fenster, das die ungespeicherten Entwürfe des fehlenden Bereichs
// aufnimmt. Gemessen wird, womit der Start-Ablauf createWindow bestellt; was
// createWindow daraus macht, braucht Electron und wird an der Programmdatei
// abgenommen.
describe('Ersatz-Fenster nach fehlendem Bereich (4T-003187)', () => {
  const LAGE_1 = { x: 140, y: 90, width: 1010, height: 720 };
  const LAGE_2 = { x: 1300, y: 60, width: 610, height: 480 };
  const REITER = [{ paths: [path.join(FEHLT, 'Notiz.md')], activeIndex: 0 }];
  const fensterStand = (bounds, maximized, panes = REITER) => ({ bounds, maximized, panes });
  const arbeitsbereich = (rootPath, fensterListe, id = 'ws-1') => ({
    id,
    name: 'Projekt',
    color: 'blue',
    open: true,
    lastOpenedAt: null,
    app: { area: { rootPath }, windows: fensterListe },
  });
  const bestellt = (fenster) => fenster.map((win) => win.bestellt);

  const ERSATZ = { bounds: LAGE_1, maximized: true, reiter: [], bereich: null, entwuerfe: [] };
  const VORGABE = { bounds: null, maximized: false, reiter: [], bereich: null, entwuerfe: [] };

  it('AK1: übernimmt Lage, Größe und Maximierung, ohne Reiter und ohne Bereich', async () => {
    const fenster = await starte({
      apps: [{ area: { rootPath: FEHLT }, windows: [fensterStand(LAGE_1, true)] }],
    });
    expect(bestellt(fenster)).toEqual([ERSATZ]);
  });

  it('AK1: nimmt bei mehreren fehlenden Bereichen das erste nicht hergestellte Fenster', async () => {
    const fenster = await starte({
      apps: [
        {
          area: { rootPath: FEHLT },
          windows: [fensterStand(LAGE_1, true), fensterStand(LAGE_2, false)],
        },
        { area: { rootPath: `${FEHLT}-2` }, windows: [fensterStand(LAGE_2, false)] },
      ],
    });
    expect(bestellt(fenster)).toEqual([ERSATZ]);
  });

  // Von der Steuerung entschieden am 2026-12-23: streng das erste nicht
  // hergestellte Fenster, wie bei ausgeschalteter Wiederherstellung. Trägt es
  // keine Lage (im Vollbild gesichert), bleibt es bei der Vorgabe, auch wenn
  // ein weiteres Fenster eine Lage hätte.
  it('AK1: das erste Fenster ohne Lage führt auf die Vorgabe, nicht auf das zweite', async () => {
    const fenster = await starte({
      apps: [
        {
          area: { rootPath: FEHLT },
          windows: [fensterStand(null, false), fensterStand(LAGE_2, true)],
        },
        { area: { rootPath: `${FEHLT}-2` }, windows: [fensterStand(LAGE_1, true)] },
      ],
    });
    expect(bestellt(fenster)).toEqual([VORGABE]);
  });

  it('AK2: dasselbe gilt für einen offenen Arbeitsbereich mit fehlendem Ordner', async () => {
    const fenster = await starte({
      apps: [],
      workspaces: [arbeitsbereich(FEHLT, [fensterStand(LAGE_1, true)])],
    });
    expect(bestellt(fenster)).toEqual([ERSATZ]);
  });

  it('AK2: fehlen Applikation und Arbeitsbereich, gilt das Fenster der Applikation', async () => {
    const fenster = await starte({
      apps: [{ area: { rootPath: FEHLT }, windows: [fensterStand(LAGE_1, true)] }],
      workspaces: [arbeitsbereich(`${FEHLT}-2`, [fensterStand(LAGE_2, false)])],
    });
    expect(bestellt(fenster)).toEqual([ERSATZ]);
  });

  it('AK3: ohne gespeicherte Sitzung gilt die Vorgabe-Größe', async () => {
    expect(bestellt(await starte({ apps: [] }))).toEqual([VORGABE]);
  });

  it('Gegenprobe: mit vorhandenem Ordner kommen Lage, Maximierung, Reiter und Bereich an', async () => {
    const fenster = await starte({
      apps: [{ area: { rootPath: VORHANDEN }, windows: [fensterStand(LAGE_1, true)] }],
    });
    expect(fenster).toHaveLength(1);
    expect(fenster[0].bestellt).toMatchObject({ bounds: LAGE_1, maximized: true, reiter: REITER });
    expect(fenster[0].bestellt.bereich.rootPath).toBe(VORHANDEN);
  });

  it('Gegenprobe: bei ausgeschalteter Wiederherstellung bleiben Lage und Maximierung wie bisher', async () => {
    const fenster = await starte({
      apps: [{ area: { rootPath: FEHLT }, windows: [fensterStand(LAGE_1, true)] }],
      restoreSession: false,
    });
    expect(bestellt(fenster)).toEqual([ERSATZ]);
    // Der Hinweis käme erst mit dem Zeigen des Fensters; ohne diesen Schritt
    // wäre die folgende Zusicherung leer.
    fenster[0].zeige();
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
  });

  it('Gegenprobe: neben einer hergestellten Applikation entsteht kein Ersatz-Fenster', async () => {
    const fenster = await starte({
      apps: [
        { area: { rootPath: FEHLT }, windows: [fensterStand(LAGE_1, true)] },
        { area: { rootPath: VORHANDEN }, windows: [fensterStand(LAGE_2, false)] },
      ],
    });
    expect(fenster).toHaveLength(1);
    expect(fenster[0].bestellt).toMatchObject({ bounds: LAGE_2, maximized: false });
    expect(fenster[0].bestellt.bereich.rootPath).toBe(VORHANDEN);
  });

  describe('Fenster für die ungespeicherten Entwürfe des fehlenden Bereichs', () => {
    const entwurf = (area) => ({
      id: 'entwurf-1',
      area,
      workspaceId: null,
      appKey: null,
      content: 'nie gespeichert',
      tabSettings: {},
      order: 0,
    });

    it('öffnet neben einer hergestellten Applikation in der Lage des fehlenden Fensters', async () => {
      const fenster = await starte({
        apps: [
          { area: { rootPath: FEHLT }, windows: [fensterStand(LAGE_1, true)] },
          { area: { rootPath: VORHANDEN }, windows: [fensterStand(LAGE_2, false)] },
        ],
        entwuerfe: [entwurf(FEHLT)],
      });
      expect(fenster).toHaveLength(2);
      expect(fenster[0].bestellt).toMatchObject({ bounds: LAGE_2, maximized: false });
      expect(fenster[0].bestellt.entwuerfe).toEqual([]);
      expect(fenster[1].bestellt).toEqual({ ...ERSATZ, entwuerfe: ['entwurf-1'] });
    });

    it('Gegenprobe: ohne fehlenden Bereich bleibt es bei der Vorgabe-Größe', async () => {
      const fenster = await starte({
        apps: [{ area: { rootPath: VORHANDEN }, windows: [fensterStand(LAGE_2, false)] }],
        entwuerfe: [entwurf(null)],
      });
      expect(fenster).toHaveLength(2);
      expect(fenster[1].bestellt).toEqual({ ...VORGABE, entwuerfe: ['entwurf-1'] });
    });
  });
});

// 4T-003187 (Story 4S-000020 AK1, im Prüf-Block der Aufgabe AK4): Der
// gewöhnliche Neustart läuft über die echte Sicherung aus
// window-persistence.js, damit Speichern und Anwenden in einem Zug gemessen
// sind.
describe('Gewöhnlicher Neustart mit mehreren Fenstern (4T-003187)', () => {
  const LAGE_1 = { x: 140, y: 90, width: 1010, height: 720 };
  const LAGE_2 = { x: 1300, y: 60, width: 610, height: 480 };
  // Fenster-Ersatz für die echte Sicherung: maximiert liefert getBounds die
  // Bildschirm-Fläche und getNormalBounds die Lage davor, wie Electron.
  const offenesFenster = (id, lage, maximiert) => ({
    webContents: { id },
    isDestroyed: () => false,
    isFullScreen: () => false,
    isMaximized: () => maximiert,
    isMinimized: () => false,
    getBounds: () => (maximiert ? { x: -8, y: -8, width: 1936, height: 1096 } : lage),
    getNormalBounds: () => lage,
  });

  it('jedes Fenster behält über Sichern und Neustart seinen eigenen Zustand', async () => {
    const offen = new Map([
      [1, offenesFenster(1, LAGE_1, true)],
      [2, offenesFenster(2, LAGE_2, false)],
    ]);
    let stand = null;
    const sicherung = createWindowPersistence({
      appRegistry: {
        appIds: () => [10],
        windowsOf: () => [1, 2],
        getArea: () => ({ rootPath: VORHANDEN }),
        getWorkspace: () => null,
        getAppKey: () => null,
      },
      getStore: () => ({
        set: (wert) => {
          stand = JSON.parse(JSON.stringify(wert));
        },
      }),
      windows: () => offen,
      activeBooks: () => new Map(),
      activeShelves: () => new Map(),
      workspacesState: () => [],
    });
    sicherung.sichereUndSperreBeimBeenden();

    const fenster = await starte({ apps: stand.apps });
    expect(
      fenster.map((win) => win.bestellt).map(({ bounds, maximized }) => ({ bounds, maximized })),
    ).toEqual([
      { bounds: LAGE_1, maximized: true },
      { bounds: LAGE_2, maximized: false },
    ]);
  });
});
