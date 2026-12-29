// 4T-002876 (Epic 3E-000451), Plan-Punkte 6 bis 8, AK3 und AK5: «Eigene
// Version behalten» gilt nur gegen den Stand, den der Anwender im
// Konflikt-Dialog gesehen hat.
//
// Belegt werden im Hauptprozess:
// - Jede Konflikt-Antwort von `file:save` trägt den vorgefundenen Stand
//   (`vorgefunden`), auch wenn der Zusammenstoß erst im Baustein entsteht.
// - Speichern mit diesem Stand als Erwartung und `force` schreibt und sichert
//   die überschriebene fremde Fassung in der Historie.
// - Hat sich die Datei nach dem Dialog erneut geändert, schreibt dasselbe
//   Speichern nicht, sondern meldet wieder einen Konflikt mit dem neuen Stand.
// - Erzwungenes Speichern ohne Erwartung wird abgewiesen (`force-ohne-stand`),
//   geschrieben ist nichts.
// - Der zweite Konflikt-Dialog nennt seinen Grund (`save.conflictMessageAgain`).
// - Der Fehler-Dialog zu `force-ohne-stand` zeigt den allgemeinen Satz, nie
//   die Kennung.
//
// 4T-003447 (Block «mit eingeschalteter Historisierung»): dieselbe Zusage mit
// der echten Historie und echter Begleitdatei, wenn die überschriebene Fassung
// aus der Anwendung selbst stammt und ihr Paket noch offen ist.
//
// Den Anzeige-Prozess (Schleife in `schreibeReiter`) deckt
// test/unit/renderer/eigene-version-behalten-reiter.test.js. Aufbau der Kanäle
// nach dem Vorbild test/unit/speichern-über-den-baustein.test.js.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PFAD_KANAELE = require.resolve('../../src/main/ipc/files.js');
const PFAD_IO = require.resolve('../../src/main/documents/document-parts-io.js');

const { registerFilesIpc } = require(PFAD_KANAELE);
const { registerDialogsIpc } = require('../../src/main/ipc/dialogs.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { createMddHistory } = require('../../src/main/documents/mdd-history.js');
const mddStore = require('../../src/main/documents/mdd-store.js');

const fragment = (sprache) =>
  JSON.parse(
    fs.readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        `../../src/i18n/fragments/${sprache}/document.json`,
      ),
      'utf8',
    ),
  );
const DE = fragment('de');

const tmpDirs = [];
afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');

function notiz(inhalt) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-eigene-version-'));
  tmpDirs.push(d);
  const datei = path.join(d, 'Notiz.md');
  fs.writeFileSync(datei, inhalt, 'utf8');
  return datei;
}

// Die Kanäle mit nachgebauten Dialogen; `historie` hält jeden Aufruf von
// `recordMddOnSave` als Paar aus altem und neuem Stand fest. `echteHistorie`
// (4T-003447) ersetzt den Mitschnitt durch die Fabrik der Anwendung.
function kanaele(registrieren = registerFilesIpc, echteHistorie = null) {
  const handlers = new Map();
  const historie = [];
  registrieren((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
      showSaveDialog: async () => ({ canceled: true }),
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_w, k) => k,
    isMddPath: (p) => /\.mdd[ab]?$/i.test(p),
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: async (_owner, _pfad, alt, neu) => {
      historie.push([alt, neu]);
      return { ok: true };
    },
    ...(echteHistorie && {
      resolveHistoryFor: echteHistorie.resolveHistoryFor,
      recordMddOnSave: echteHistorie.recordMddOnSave,
    }),
    saveGuard,
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
  });
  const ev = { sender: { id: 1 } };
  return {
    historie,
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
  };
}

// Lädt files.js frisch gegen einen ersetzten Leser und stellt danach den
// Ursprung wieder her (Vorbild `kanalMitErsatz` in
// speichern-über-den-baustein.test.js).
function kanalMitLeser(bau) {
  const echt = require(PFAD_IO);
  const gesichert = require.cache[PFAD_KANAELE];
  try {
    delete require.cache[PFAD_KANAELE];
    require.cache[PFAD_IO].exports = { ...echt, readStateForSave: bau(echt) };
    return require(PFAD_KANAELE).registerFilesIpc;
  } finally {
    require.cache[PFAD_IO].exports = echt;
    require.cache[PFAD_KANAELE] = gesichert;
  }
}

// Der echte Dialog-Kanal mit dem deutschen Fragment als Sprache.
function dialoge() {
  const handlers = new Map();
  const gezeigt = [];
  registerDialogsIpc((k, fn) => handlers.set(k, fn), {
    app: { getPath: () => os.tmpdir() },
    dialog: {
      showMessageBox: async (_w, optionen) => {
        gezeigt.push(optionen);
        return { response: 1 };
      },
    },
    shell: {},
    session: {},
    senderWindow: () => null,
    tForWindow: (_w, k) => (k in DE ? DE[k] : k),
    getStore: () => ({ get: () => undefined }),
  });
  const ev = { sender: { id: 1 } };
  return {
    gezeigt,
    konflikt: (opts) => handlers.get('dialog:confirmConflict')(ev, opts),
    fehler: (angabe) => handlers.get('dialog:showSaveError')(ev, angabe),
  };
}

describe('Eigene Version behalten im Hauptprozess (4T-002876)', () => {
  it('Plan-Punkt 6: die Konflikt-Antwort trägt den vorgefundenen Stand', async () => {
    const datei = notiz('fremd\n');

    const r = await kanaele().speichere(datei, 'eigen\n', { expected: 'alt\n' });

    expect(r).toMatchObject({ ok: false, reason: 'conflict', vorgefunden: 'fremd\n' });
    expect(lies(datei)).toBe('fremd\n');
  });

  it('Plan-Punkt 6: auch ein Zusammenstoß im Baustein trägt den Stand, frisch gelesen', async () => {
    const datei = notiz('alt\n');
    let aufrufe = 0;
    // Nach dem Lesen im Platz schreibt ein anderer; allein der Vergleich des
    // Bausteins sieht diesen Einschub, ohne gelesenen Text.
    const registrieren = kanalMitLeser((echt) => async (p) => {
      aufrufe += 1;
      const stand = await echt.readStateForSave(p);
      if (aufrufe === 2) fs.writeFileSync(datei, 'fremd\n', 'utf8');
      return stand;
    });

    const r = await kanaele(registrieren).speichere(datei, 'eigen\n', { expected: 'alt\n' });

    expect(r).toMatchObject({ ok: false, reason: 'conflict', vorgefunden: 'fremd\n' });
    expect(lies(datei)).toBe('fremd\n');
  });

  it('AK3: «eigene behalten» gegen den gesehenen Stand schreibt und sichert die fremde Fassung', async () => {
    const datei = notiz('fremd\n');
    const k = kanaele();
    const erste = await k.speichere(datei, 'eigen\n', { expected: 'alt\n' });

    const r = await k.speichere(datei, 'eigen\n', { expected: erste.vorgefunden, force: true });

    expect(r).toMatchObject({ ok: true, gesichert: true });
    expect(lies(datei)).toBe('eigen\n');
    // Die überschriebene fremde Fassung liegt als alter Stand in der Historie,
    // auch bei abgeschalteter Historisierung. 4T-003504: Sie wird vor dem
    // Schreiben gesichert (erster Eintrag, alter und neuer Stand gleich), der
    // geschriebene Stand folgt danach.
    expect(k.historie).toEqual([
      ['fremd\n', 'fremd\n'],
      ['fremd\n', 'eigen\n'],
    ]);
  });

  it('AK3: eine Änderung nach dem Dialog wird nicht überschrieben, der Konflikt kommt erneut', async () => {
    const datei = notiz('fremd\n');
    const k = kanaele();
    const erste = await k.speichere(datei, 'eigen\n', { expected: 'alt\n' });
    // Während der Dialog offen ist, ändert ein anderer die Datei erneut.
    fs.writeFileSync(datei, 'noch einmal fremd\n', 'utf8');

    const r = await k.speichere(datei, 'eigen\n', { expected: erste.vorgefunden, force: true });

    expect(r).toMatchObject({
      ok: false,
      reason: 'conflict',
      vorgefunden: 'noch einmal fremd\n',
    });
    expect(lies(datei)).toBe('noch einmal fremd\n');
    expect(k.historie).toHaveLength(0);
  });

  it('Plan-Punkt 8: erzwungenes Speichern ohne Bezugs-Stand wird abgewiesen', async () => {
    const datei = notiz('fremd\n');
    const k = kanaele();

    const r = await k.speichere(datei, 'eigen\n', { force: true });

    expect(r).toEqual({ ok: false, code: 'force-ohne-stand', error: 'force-ohne-stand' });
    expect(lies(datei)).toBe('fremd\n');
    expect(k.historie).toHaveLength(0);
  });
});

describe('Eigene Version behalten mit eingeschalteter Historisierung (4T-003447)', () => {
  // Die Historie der Anwendung mit ihren Vorgabe-Zeiten: Ein Paket fasst
  // Speicherungen zusammen, die höchstens zwei Minuten auseinander liegen.
  function mitHistorie() {
    const historie = createMddHistory({
      getStore: () => ({ get: (k, vorgabe) => (k === 'historyEnabled' ? true : vorgabe) }),
      areaOfWindow: () => null,
      readAreaHistoryDefault: async () => undefined,
    });
    return { historie, k: kanaele(registerFilesIpc, historie) };
  }

  // Alle wiederherstellbaren Fassungen, der Ausgangsstand zuerst.
  function fassungen(datei) {
    const gelesen = mddStore.parseContainer(lies(datei.replace(/\.md$/, '.mdd')));
    expect(gelesen.ok).toBe(true);
    const { history } = gelesen.container;
    const alle = [];
    for (let seq = -1; seq < history.packets.length; seq++) {
      alle.push(mddStore.reconstructRevision(history, seq));
    }
    return alle;
  }

  // Ein Workflow der Anwendung schreibt die Datei und trägt sein Paket ein.
  async function workflowSchreibt(historie, datei, vorher, nachher) {
    fs.writeFileSync(datei, nachher, 'utf8');
    expect(await historie.recordMddOnSave(null, datei, vorher, nachher)).toEqual({ ok: true });
  }

  async function ueberschreibeNachDialog(k, datei, text, erwartet) {
    const erste = await k.speichere(datei, text, { expected: erwartet });
    expect(erste).toMatchObject({ ok: false, reason: 'conflict' });
    const r = await k.speichere(datei, text, { expected: erste.vorgefunden, force: true });
    expect(r).toMatchObject({ ok: true, gesichert: true });
  }

  it('die eben von einem Workflow geschriebene Fassung bleibt abrufbar', async () => {
    const datei = notiz('Ausgang\n');
    const { historie, k } = mitHistorie();
    await workflowSchreibt(historie, datei, 'Ausgang\n', 'Ausgang\nWorkflow\n');

    await ueberschreibeNachDialog(k, datei, 'Eigene\n', 'Ausgang\n');

    expect(lies(datei)).toBe('Eigene\n');
    expect(fassungen(datei)).toEqual(['Ausgang\n', 'Ausgang\nWorkflow\n', 'Eigene\n']);
  });

  it('sie bleibt es auch, wenn der Anwender danach gewöhnlich weiter speichert', async () => {
    const datei = notiz('Ausgang\n');
    const { historie, k } = mitHistorie();
    await workflowSchreibt(historie, datei, 'Ausgang\n', 'Ausgang\nWorkflow\n');
    await ueberschreibeNachDialog(k, datei, 'Eigene\n', 'Ausgang\n');

    await k.speichere(datei, 'Eigene 2\n', { expected: 'Eigene\n' });
    await k.speichere(datei, 'Eigene 3\n', { expected: 'Eigene 2\n' });

    // Das gewöhnliche Speichern danach fasst wieder zusammen.
    expect(fassungen(datei)).toEqual(['Ausgang\n', 'Ausgang\nWorkflow\n', 'Eigene 3\n']);
  });

  it('sie bleibt es auch, wenn die eigene Fassung dem Ausgangsstand gleicht', async () => {
    const datei = notiz('Ausgang\n');
    const { historie, k } = mitHistorie();
    await workflowSchreibt(historie, datei, 'Ausgang\n', 'Ausgang\nWorkflow\n');

    await ueberschreibeNachDialog(k, datei, 'Ausgang\n', 'Zuletzt gelesen\n');

    expect(fassungen(datei)).toEqual(['Ausgang\n', 'Ausgang\nWorkflow\n', 'Ausgang\n']);
  });

  it('Kontrolle: zwei gewöhnliche Speicherungen bleiben ein Eintrag', async () => {
    const datei = notiz('Ausgang\n');
    const { k } = mitHistorie();

    await k.speichere(datei, 'Eins\n', { expected: 'Ausgang\n' });
    await k.speichere(datei, 'Zwei\n', { expected: 'Eins\n' });

    expect(fassungen(datei)).toEqual(['Ausgang\n', 'Zwei\n']);
  });
});

describe('Dialoge zu «Eigene Version behalten» (4T-002876, AK5)', () => {
  it('Auflage 2: der zweite Konflikt-Dialog nennt seinen Grund, der erste den gewohnten Satz', async () => {
    const dlg = dialoge();

    expect(await dlg.konflikt({ detail: 'C:\\A\\Notiz.md' })).toBe('keepOurs');
    expect(await dlg.konflikt({ detail: 'C:\\A\\Notiz.md', erneut: true })).toBe('keepOurs');

    expect(dlg.gezeigt[0].message).toBe(DE['save.conflictMessage']);
    expect(dlg.gezeigt[1].message).toBe(DE['save.conflictMessageAgain']);
    expect(dlg.gezeigt[1].message).not.toBe(dlg.gezeigt[0].message);
    expect(dlg.gezeigt[1].detail).toBe('C:\\A\\Notiz.md');
  });

  it.each(['de', 'en', 'es', 'fr', 'it'])(
    'der Satz des zweiten Dialogs steht in der Sprache %s und unterscheidet sich vom ersten',
    (sprache) => {
      const f = fragment(sprache);
      expect(typeof f['save.conflictMessageAgain']).toBe('string');
      expect(f['save.conflictMessageAgain'].length).toBeGreaterThan(20);
      expect(f['save.conflictMessageAgain']).not.toBe(f['save.conflictMessage']);
    },
  );

  it('der Fehler-Dialog zu force-ohne-stand zeigt den allgemeinen Satz ohne Kennung', async () => {
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const dlg = dialoge();
      await dlg.fehler({
        pfad: 'C:\\A\\Notiz.md',
        code: 'force-ohne-stand',
        roh: 'force-ohne-stand',
      });

      const { detail } = dlg.gezeigt[0];
      expect(detail).toBe(`C:\\A\\Notiz.md\n${DE['save.error.general']}`);
      expect(detail).not.toContain('force');
    } finally {
      protokoll.mockRestore();
    }
  });
});
