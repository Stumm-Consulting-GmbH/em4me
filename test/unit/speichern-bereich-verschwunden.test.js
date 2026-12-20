// 4T-003204 (Bündel 3E-000494): Speichern, wenn der Ordner des Bereichs
// verschwunden ist, während ein Fenster des Bereichs offen ist.
//
// Die Kanäle `file:save` und `file:saveAs` in src/main/ipc/files.js laufen
// hier echt, samt Schreib-Baustein; der Bereich ist ein echter Ordner im
// Temp-Verzeichnis, und «fehlt» entsteht, indem die Prüfung ihn mit
// `fs.rmSync` wirklich löscht. Nachgebaut sind nur die Electron-Dialoge, das
// Fenster und die Zustellung an eine Applikation ohne Bereich
// (`oeffneOhneBereich`, als Spur der Aufrufe). Der Dialog
// `dialog:showAreaMissing` läuft echt über registerDialogsIpc
// (src/main/ipc/dialogs.js) mit dem deutschen Fragment als Sprache.
//
// Belegt werden (Kennbuchstaben wie im Auftrag):
// (a) `file:save` bei gelöschtem Bereichs-Ordner meldet `bereichFehlt` und
//     schreibt nichts, auch kein Ordner entsteht wieder.
// (b) `file:saveAs` nimmt bei fehlender Wurzel ein Ziel außerhalb an,
//     schreibt dort und stellt die Datei einer Applikation ohne Bereich zu;
//     die Vorbelegung liegt im Eltern-Ordner bzw. im Benutzer-Ordner.
// (b2) dasselbe als JSON Canvas: keine Zustellung.
// (c) Bei vorhandener Wurzel bleibt die Grenze: Warnung, Dialog erneut.
// (d) Der Dialog «Ordner des Bereichs fehlt»: Knöpfe, Abbruch-Knopf,
//     Rückgabewerte und ein Text, der kein Löschen behauptet.
// (f) Nach Rückkehr der Wurzel schreibt `file:save` am bisherigen Ort.
// (g) Die Vorbelegung nimmt aus dem Vorschlag des Fensters nur den Namen.
// (h) Die Wurzel wird bei jedem Aufruf neu geprüft, auch während der
//     Datei-Dialog offen ist.
// Dazu die beiden Helfer in src/main/area/bereichs-wurzel.js einzeln.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const { registerDialogsIpc } = require('../../src/main/ipc/dialogs.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const {
  bereichsWurzelFehlt,
  ersatzOrdnerFuerBereich,
} = require('../../src/main/area/bereichs-wurzel.js');

const DE = JSON.parse(
  fs.readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../src/i18n/fragments/de/document.json',
    ),
    'utf8',
  ),
);

const tmpDirs = [];
afterEach(() => {
  reihe.setzeSperrFassung(null);
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');

function ordner() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-bereich-weg-'));
  tmpDirs.push(d);
  return d;
}

// Ein Bereich als Unterordner eines eigenen Temp-Ordners; der Temp-Ordner ist
// damit der Eltern-Ordner und der erwartete Ersatz-Ordner.
function bereichsAufbau() {
  const basis = ordner();
  const bereich = path.join(basis, 'Bereich');
  fs.mkdirSync(bereich);
  return { basis, bereich };
}

// Die Kanäle mit nachgebauten Dialogen. `ziele` ist die Folge der Antworten
// des Speichern-Dialogs: ein Pfad, `null` für Abbruch oder eine Funktion, die
// beim Öffnen läuft und eine dieser beiden Antworten liefert. Festgehalten
// werden die Vorbelegungen des Dialogs, jede Meldung und jede Zustellung an
// eine Applikation ohne Bereich.
function kanaele({ bereich = null, ziele = [] } = {}) {
  const handlers = new Map();
  const spur = { vorbelegungen: [], meldungen: [], zugestellt: [], zuletzt: [] };
  const antworten = [...ziele];
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async (_owner, optionen) => {
        spur.meldungen.push(optionen);
        return { response: 0 };
      },
      showSaveDialog: async (_owner, optionen) => {
        spur.vorbelegungen.push(optionen.defaultPath);
        let wahl = antworten.length > 0 ? antworten.shift() : null;
        if (typeof wahl === 'function') wahl = await wahl();
        return wahl ? { canceled: false, filePath: wahl } : { canceled: true };
      },
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => (bereich ? { rootPath: bereich } : null),
    tForWindow: (_w, k) => k,
    isMddPath: (p) => /\.mdd[ab]?$/i.test(p),
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: async () => ({ ok: true }),
    saveGuard,
    pushRecent: (p) => spur.zuletzt.push(p),
    getStore: () => null,
    readAreaLinks: async () => [],
    oeffneOhneBereich: (dateien) => spur.zugestellt.push(dateien),
  });
  const ev = { sender: { id: 1 } };
  return {
    spur,
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
    speichereUnter: (vorschlag, text, dateiArt) =>
      handlers.get('file:saveAs')(ev, vorschlag, text, dateiArt),
  };
}

// Meldungen an der Bereichs-Grenze, erkannt an ihrem Schlüssel.
const grenzMeldungen = (spur) =>
  spur.meldungen.filter((m) => m.message === 'area.outsideSaveMessage');

describe('Speichern bei verschwundenem Bereichs-Ordner: file:save (4T-003204)', () => {
  it('(a) meldet bei gelöschtem Ordner `bereichFehlt` und schreibt nichts', async () => {
    const { bereich } = bereichsAufbau();
    const datei = path.join(bereich, 'Notiz.md');
    fs.writeFileSync(datei, 'alt\n', 'utf8');
    fs.rmSync(bereich, { recursive: true, force: true });
    const k = kanaele({ bereich });

    const r = await k.speichere(datei, 'neu\n', { expected: 'alt\n' });

    expect(r).toEqual({ ok: false, code: 'bereichFehlt', error: 'bereichFehlt' });
    expect(fs.existsSync(datei)).toBe(false);
    // Auch der Ordner selbst entsteht nicht wieder.
    expect(fs.existsSync(bereich)).toBe(false);
    expect(k.spur.meldungen).toHaveLength(0);
  });

  it('(a) gilt auch für eine Datei in einem Unterordner des Bereichs', async () => {
    const { bereich } = bereichsAufbau();
    const datei = path.join(bereich, 'Projekte', 'Notiz.md');
    fs.rmSync(bereich, { recursive: true, force: true });

    const r = await kanaele({ bereich }).speichere(datei, 'neu\n');

    expect(r).toMatchObject({ ok: false, code: 'bereichFehlt' });
    expect(fs.existsSync(bereich)).toBe(false);
  });

  it('(a) eine Datei als Wurzel statt eines Ordners gilt ebenfalls als fehlend', async () => {
    const { bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    fs.writeFileSync(bereich, 'keine Wurzel', 'utf8');

    const r = await kanaele({ bereich }).speichere(path.join(bereich, 'Notiz.md'), 'neu\n');

    expect(r).toMatchObject({ ok: false, code: 'bereichFehlt' });
    expect(lies(bereich)).toBe('keine Wurzel');
  });

  it('(a) ein Pfad außerhalb des fehlenden Bereichs bekommt nicht den Code `bereichFehlt`', async () => {
    const { basis, bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    const draussen = path.join(basis, 'Draußen.md');

    const r = await kanaele({ bereich }).speichere(draussen, 'neu\n');

    expect(r.code).not.toBe('bereichFehlt');
  });

  it('(f) nach Rückkehr der Wurzel schreibt derselbe Aufruf am bisherigen Ort', async () => {
    const { bereich } = bereichsAufbau();
    const datei = path.join(bereich, 'Notiz.md');
    fs.rmSync(bereich, { recursive: true, force: true });
    const k = kanaele({ bereich });

    const erst = await k.speichere(datei, 'neu\n');
    expect(erst).toMatchObject({ ok: false, code: 'bereichFehlt' });
    expect(fs.existsSync(datei)).toBe(false);

    // Der Ordner kommt zurück (etwa ein wieder verbundenes Netzlaufwerk); es
    // wird nichts zwischengespeichert, der nächste Aufruf prüft neu.
    fs.mkdirSync(bereich);
    const dann = await k.speichere(datei, 'neu\n');

    expect(dann).toMatchObject({ ok: true });
    expect(lies(datei)).toBe('neu\n');
  });
});

describe('Speichern unter bei verschwundenem Bereichs-Ordner: file:saveAs (4T-003204)', () => {
  it('(b) nimmt ein Ziel außerhalb an, schreibt dort und stellt es einer Applikation ohne Bereich zu', async () => {
    const { basis, bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    const ziel = path.join(basis, 'Gerettet.md');
    const k = kanaele({ bereich, ziele: [ziel] });

    const r = await k.speichereUnter(path.join(bereich, 'Notiz.md'), 'Text im Editor\n');

    expect(r).toEqual({ ok: true, path: ziel, karteiBefunde: undefined, ausserhalbBereich: true });
    expect(lies(ziel)).toBe('Text im Editor\n');
    expect(k.spur.zugestellt).toEqual([[ziel]]);
    // Vorbelegung im Eltern-Ordner des Bereichs mit dem Namen des Dokuments.
    expect(k.spur.vorbelegungen).toEqual([path.join(basis, 'Notiz.md')]);
    expect(grenzMeldungen(k.spur)).toHaveLength(0);
    expect(fs.existsSync(bereich)).toBe(false);
  });

  it('(b) ohne erreichbaren Eltern-Ordner liegt die Vorbelegung im Benutzer-Ordner', async () => {
    const basis = ordner();
    const eltern = path.join(basis, 'Laufwerk');
    const bereich = path.join(eltern, 'Bereich');
    fs.mkdirSync(bereich, { recursive: true });
    fs.rmSync(eltern, { recursive: true, force: true });
    const ziel = path.join(basis, 'Gerettet.md');
    const k = kanaele({ bereich, ziele: [ziel] });

    const r = await k.speichereUnter(path.join(bereich, 'Notiz.md'), 'Text\n');

    expect(k.spur.vorbelegungen).toEqual([path.join(os.homedir(), 'Notiz.md')]);
    expect(r).toMatchObject({ ok: true, path: ziel, ausserhalbBereich: true });
    expect(lies(ziel)).toBe('Text\n');
  });

  it('(b2) als JSON Canvas: geschrieben, aber keine Zustellung an eine Applikation ohne Bereich', async () => {
    const { basis, bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    const ziel = path.join(basis, 'Tafel.canvas');
    const INHALT = '{"nodes":[],"edges":[]}';
    const k = kanaele({ bereich, ziele: [ziel] });

    const r = await k.speichereUnter(path.join(bereich, 'Tafel.canvas'), INHALT, 'jsonCanvas');

    expect(r).toMatchObject({ ok: true, path: ziel, ausserhalbBereich: true });
    expect(lies(ziel)).toBe(INHALT);
    expect(k.spur.zugestellt).toEqual([]);
    expect(k.spur.vorbelegungen).toEqual([path.join(basis, 'Tafel.canvas')]);
  });

  it('(b) ein Ziel innerhalb des fehlenden Bereichs ist kein Ziel außerhalb', async () => {
    const { bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    const ziel = path.join(bereich, 'Notiz.md');
    const k = kanaele({ bereich, ziele: [ziel] });

    const r = await k.speichereUnter(ziel, 'Text\n');

    // Der Ordner fehlt, also scheitert das Schreiben; zugestellt wird nichts,
    // und das Merkmal «außerhalb» trägt die Antwort nicht.
    expect(r.ok).toBe(false);
    expect(r.ausserhalbBereich).toBeUndefined();
    expect(k.spur.zugestellt).toEqual([]);
  });

  it('(c) bei vorhandener Wurzel wird ein Ziel außerhalb abgewiesen, die zweite Wahl im Bereich geschrieben', async () => {
    const { basis, bereich } = bereichsAufbau();
    const draussen = path.join(basis, 'Draußen.md');
    const drinnen = path.join(bereich, 'Drinnen.md');
    const k = kanaele({ bereich, ziele: [draussen, drinnen] });

    const r = await k.speichereUnter(path.join(bereich, 'Notiz.md'), 'Text\n');

    expect(grenzMeldungen(k.spur)).toHaveLength(1);
    expect(k.spur.vorbelegungen).toEqual([
      path.join(bereich, 'Notiz.md'),
      path.join(bereich, 'Draußen.md'),
    ]);
    expect(r).toEqual({ ok: true, path: drinnen, karteiBefunde: undefined });
    expect(lies(drinnen)).toBe('Text\n');
    expect(fs.existsSync(draussen)).toBe(false);
    expect(k.spur.zugestellt).toEqual([]);
  });

  it('(c) bei vorhandener Wurzel und Abbruch nach der Warnung ist nichts geschrieben', async () => {
    const { basis, bereich } = bereichsAufbau();
    const draussen = path.join(basis, 'Draußen.md');
    const k = kanaele({ bereich, ziele: [draussen, null] });

    const r = await k.speichereUnter(path.join(bereich, 'Notiz.md'), 'Text\n');

    expect(r).toEqual({ ok: false, canceled: true });
    expect(grenzMeldungen(k.spur)).toHaveLength(1);
    expect(fs.existsSync(draussen)).toBe(false);
    expect(k.spur.zugestellt).toEqual([]);
  });

  it('(g) aus einem Vorschlag außerhalb zählt nur der Name; bei Abbruch ist nichts geschrieben', async () => {
    const { basis, bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    const anderer = ordner();
    fs.mkdirSync(path.join(anderer, 'Sub'));
    const vorschlag = path.join(anderer, 'Sub', 'x.md');
    const k = kanaele({ bereich, ziele: [null] });

    const r = await k.speichereUnter(vorschlag, 'Text\n');

    expect(k.spur.vorbelegungen).toEqual([path.join(basis, 'x.md')]);
    expect(path.dirname(k.spur.vorbelegungen[0])).not.toBe(path.dirname(vorschlag));
    expect(r).toEqual({ ok: false, canceled: true });
    expect(fs.existsSync(vorschlag)).toBe(false);
    expect(fs.readdirSync(path.join(anderer, 'Sub'))).toEqual([]);
    expect(fs.readdirSync(basis)).toEqual([]);
    expect(k.spur.zugestellt).toEqual([]);
  });

  it('(g) ohne Vorschlag belegt der Dialog «Unbenannt» im Ersatz-Ordner vor', async () => {
    const { basis, bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    const k = kanaele({ bereich, ziele: [null] });

    await k.speichereUnter(null, 'Text\n');

    expect(k.spur.vorbelegungen).toEqual([path.join(basis, 'save.untitled.md')]);
  });

  it('(h) kehrt die Wurzel zwischen zwei Aufrufen zurück, weist der zweite ein Ziel außerhalb wieder ab', async () => {
    const { basis, bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    const erstesZiel = path.join(basis, 'Erstes.md');
    const zweitesZiel = path.join(basis, 'Zweites.md');
    const k = kanaele({ bereich, ziele: [erstesZiel, zweitesZiel, null] });

    const erst = await k.speichereUnter(path.join(bereich, 'Notiz.md'), 'eins\n');
    expect(erst).toMatchObject({ ok: true, ausserhalbBereich: true });
    expect(lies(erstesZiel)).toBe('eins\n');

    fs.mkdirSync(bereich);
    const dann = await k.speichereUnter(path.join(bereich, 'Notiz.md'), 'zwei\n');

    expect(dann).toEqual({ ok: false, canceled: true });
    expect(grenzMeldungen(k.spur)).toHaveLength(1);
    expect(fs.existsSync(zweitesZiel)).toBe(false);
    // Die Vorbelegung des zweiten Aufrufs liegt wieder im Bereich.
    expect(k.spur.vorbelegungen.slice(1)).toEqual([
      path.join(bereich, 'Notiz.md'),
      path.join(bereich, 'Zweites.md'),
    ]);
    expect(k.spur.zugestellt).toEqual([[erstesZiel]]);
  });

  it('(h) kehrt die Wurzel zurück, während der Datei-Dialog offen ist, wird das Ziel außerhalb abgewiesen', async () => {
    const { basis, bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    const draussen = path.join(basis, 'Draußen.md');
    const kehrtZurueck = () => {
      fs.mkdirSync(bereich);
      return draussen;
    };
    const k = kanaele({ bereich, ziele: [kehrtZurueck, null] });

    const r = await k.speichereUnter(path.join(bereich, 'Notiz.md'), 'Text\n');

    expect(r).toEqual({ ok: false, canceled: true });
    expect(grenzMeldungen(k.spur)).toHaveLength(1);
    expect(fs.existsSync(draussen)).toBe(false);
    expect(k.spur.zugestellt).toEqual([]);
    // Erste Vorbelegung im Ersatz-Ordner, die zweite nach der Warnung im
    // zurückgekehrten Bereich.
    expect(k.spur.vorbelegungen).toEqual([
      path.join(basis, 'Notiz.md'),
      path.join(bereich, 'Draußen.md'),
    ]);
  });
});

describe('Dialog «Ordner des Bereichs fehlt» (4T-003204)', () => {
  function bereichsDialog(antwort) {
    const handlers = new Map();
    const gezeigt = [];
    registerDialogsIpc((k, fn) => handlers.set(k, fn), {
      app: { getPath: () => os.tmpdir() },
      dialog: {
        showMessageBox: async (_w, optionen) => {
          gezeigt.push(optionen);
          return { response: antwort };
        },
      },
      shell: {},
      session: {},
      senderWindow: () => null,
      tForWindow: (_w, k) => (k in DE ? DE[k] : k),
      getStore: () => ({ get: () => undefined }),
    });
    return {
      gezeigt,
      frage: (angabe) => handlers.get('dialog:showAreaMissing')({ sender: { id: 1 } }, angabe),
    };
  }

  it('(d) zeigt drei Knöpfe in fester Reihenfolge, «Abbrechen» als Abbruch-Knopf, den Pfad im Detail', async () => {
    const dlg = bereichsDialog(2);
    const pfad = path.join(os.tmpdir(), 'Bereich', 'Notiz.md');

    await dlg.frage({ pfad });

    expect(dlg.gezeigt).toHaveLength(1);
    const o = dlg.gezeigt[0];
    expect(o.buttons).toEqual([
      DE['save.areaMissingRetry'],
      DE['save.areaMissingSaveAs'],
      DE['save.areaMissingCancel'],
    ]);
    expect(o.cancelId).toBe(2);
    expect(o.title).toBe(DE['save.areaMissingTitle']);
    expect(o.message).toBe(DE['save.areaMissingMessage']);
    expect(o.detail).toBe(pfad);
  });

  it.each([
    [0, 'retry'],
    [1, 'saveAs'],
    [2, 'cancel'],
    [7, 'cancel'],
  ])('(d) Antwort %i liefert %s', async (antwort, erwartet) => {
    expect(await bereichsDialog(antwort).frage({ pfad: 'C:\\B\\n.md' })).toBe(erwartet);
  });

  it('(d) ohne Pfad-Angabe bleibt das Detail leer', async () => {
    const dlg = bereichsDialog(2);
    await dlg.frage(undefined);
    expect(dlg.gezeigt[0].detail).toBe('');
  });

  it('(d) der deutsche Text sagt «fehlt oder ist nicht erreichbar» und behauptet kein Löschen', () => {
    expect(DE['save.areaMissingMessage']).toContain('fehlt oder ist nicht erreichbar');
    for (const k of [
      'save.areaMissingTitle',
      'save.areaMissingMessage',
      'save.areaMissingRetry',
      'save.areaMissingSaveAs',
      'save.areaMissingCancel',
    ]) {
      expect(typeof DE[k]).toBe('string');
      expect(DE[k]).not.toMatch(/gelöscht/i);
    }
  });
});

describe('Helfer der Bereichs-Wurzel (4T-003204)', () => {
  it('bereichsWurzelFehlt: ein vorhandener Ordner fehlt nicht', async () => {
    expect(await bereichsWurzelFehlt(ordner())).toBe(false);
  });

  it('bereichsWurzelFehlt: ein gelöschter Ordner fehlt', async () => {
    const d = ordner();
    fs.rmSync(d, { recursive: true, force: true });
    expect(await bereichsWurzelFehlt(d)).toBe(true);
  });

  it('bereichsWurzelFehlt: eine Datei statt eines Ordners fehlt', async () => {
    const datei = path.join(ordner(), 'Wurzel.md');
    fs.writeFileSync(datei, 'x', 'utf8');
    expect(await bereichsWurzelFehlt(datei)).toBe(true);
  });

  it('bereichsWurzelFehlt: jeder Fehler der Abfrage gilt als «fehlt»', async () => {
    const verweigert = {
      stat: async () => {
        throw Object.assign(new Error('Zugriff verweigert'), { code: 'EACCES' });
      },
    };
    expect(await bereichsWurzelFehlt('C:\\Bereich', verweigert)).toBe(true);
  });

  it.each([[''], [undefined], [null], [42]])(
    'bereichsWurzelFehlt: %s ist kein Bereich und fehlt deshalb nicht',
    async (wurzel) => {
      expect(await bereichsWurzelFehlt(wurzel)).toBe(false);
    },
  );

  it('ersatzOrdnerFuerBereich: der erreichbare Eltern-Ordner', async () => {
    const { basis, bereich } = bereichsAufbau();
    fs.rmSync(bereich, { recursive: true, force: true });
    expect(await ersatzOrdnerFuerBereich(bereich)).toBe(basis);
  });

  it('ersatzOrdnerFuerBereich: fehlt auch der Eltern-Ordner, der Benutzer-Ordner', async () => {
    const basis = ordner();
    const bereich = path.join(basis, 'Laufwerk', 'Bereich');
    expect(await ersatzOrdnerFuerBereich(bereich)).toBe(os.homedir());
  });

  it('ersatzOrdnerFuerBereich: eine Datei als Eltern zählt nicht als erreichbarer Ordner', async () => {
    const basis = ordner();
    const eltern = path.join(basis, 'Datei');
    fs.writeFileSync(eltern, 'x', 'utf8');
    expect(await ersatzOrdnerFuerBereich(path.join(eltern, 'Bereich'))).toBe(os.homedir());
  });

  it('ersatzOrdnerFuerBereich: für ein Laufwerks-Wurzelverzeichnis und ohne Angabe der Benutzer-Ordner', async () => {
    expect(await ersatzOrdnerFuerBereich(path.parse(os.tmpdir()).root)).toBe(os.homedir());
    expect(await ersatzOrdnerFuerBereich('')).toBe(os.homedir());
    expect(await ersatzOrdnerFuerBereich(undefined)).toBe(os.homedir());
  });
});
