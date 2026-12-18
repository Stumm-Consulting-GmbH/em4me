// 4T-002875 (Epic 3E-000451): Speichern und Speichern unter schreiben über den
// Schreib-Baustein (src/main/documents/schreib-reihe.js), die Teilungs-Frage
// steht vor der Reihe. Die Kanäle `file:save` (Weg W1) und `file:saveAs` (Weg
// W2) in src/main/ipc/files.js laufen hier echt, samt Baustein, Teile-Schreiber
// und Konflikt-Vergleich; nachgebaut sind nur die Electron-Dialoge, das
// Fenster und die Historie (als Spur der Aufrufe).
//
// Belegt werden (Plan-Punkt 9 der Aufgabe):
// - Zwei gleichzeitige Speichervorgänge derselben Datei laufen nacheinander;
//   die Historie zeigt die Kette alt → X, X → Y (AK1).
// - Ein Einschub zwischen Vorlauf und Platz und einer unmittelbar vor dem
//   Schreiben endet als Konflikt, geschrieben ist nichts (AK3).
// - Bei einem geteilten Dokument wird kein Teil geschrieben, wenn ein
//   geänderter Folgeteil inzwischen abweicht (AK4).
// - Speichern unter liest nach einem Zusammenstoß neu und schreibt erneut, die
//   Historie sichert den eingeschobenen Stand; nach drei Zusammenstößen
//   meldet es `collision` (AK5).
// - «Belegt» endet in beiden Kanälen ohne Schreiben mit `busy` (AK6, Teil des
//   Hauptprozesses; den Anzeige-Prozess deckt
//   test/unit/renderer/speichern-belegt-reiter.test.js).
// - Während die Teilungs-Frage offen ist, schreibt ein anderer Weg über den
//   Baustein ohne zu warten (AK2).
// - Der Fehler-Dialog zeigt Pfad und Satz in der Sprache der Anwendung, nie
//   Code oder rohen Text; der rohe Text steht im Protokoll (AK7, AK8). Die
//   Angabe dazu bildet der Anzeige-Prozess mit `speicherFehlerAngabe`
//   (src/renderer/modules/views/save-export.js) aus `pfad`, `code` und
//   `error`; diese Abbildung prüft test/unit/renderer/canvas-austausch-export.test.js.
//
// Alles über `require`, damit die Prüfung dieselben Modul-Instanzen trifft wie
// der Kanal (Vorbild test/unit/speichern-teilungs-frage-verlust.test.js). Wo
// ein Einschub an einer inneren Stelle nötig ist, ersetzt die Prüfung den
// Leser im Modul-Zwischenspeicher und lädt files.js frisch (Vorbild
// `ladeMitErsatz` in test/unit/document-parts-ausbruch.test.js), denn files.js
// übernimmt `readStateForSave` und `readDiskState` beim Laden.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PFAD_KANAELE = require.resolve('../../src/main/ipc/files.js');
const PFAD_IO = require.resolve('../../src/main/documents/document-parts-io.js');
const PFAD_WAECHTER = require.resolve('../../src/main/documents/save-guard.js');

const { registerFilesIpc } = require(PFAD_KANAELE);
const { registerDialogsIpc } = require('../../src/main/ipc/dialogs.js');
const saveGuard = require(PFAD_WAECHTER);
const { readStateForSave } = require(PFAD_IO);
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { DOKUMENT_SCHWELLE } = require('../../src/shared/document-split.js');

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
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-baustein-'));
  tmpDirs.push(d);
  return d;
}

// Ein Dokument über der Dokument-Schwelle mit Überschriften der obersten zwei
// Ebenen (Vorbild speichern-teilungs-frage-verlust.test.js).
function grossesDokument() {
  const absatz = `${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(40)}\n`;
  const teile = ['# Großes Dokument\n\n'];
  let i = 0;
  while (teile.join('').length < DOKUMENT_SCHWELLE * 1.2) {
    i += 1;
    teile.push(`## Abschnitt ${i}\n\n`);
    for (let k = 0; k < 10; k++) teile.push(absatz, '\n');
  }
  return { text: teile.join(''), letzter: i };
}

// Die Kanäle mit nachgebauten Dialogen. `frage` ist die Teilungs-Frage bzw.
// jede Meldung, `ziel` die Wahl im Speichern-Dialog; `historie` hält jeden
// Aufruf von `recordMddOnSave` als Paar aus altem und neuem Stand fest.
function kanaele(registrieren, { frage, ziel, historieAn = false } = {}) {
  const handlers = new Map();
  const historie = [];
  registrieren((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async (_owner, optionen) => (frage ? frage(optionen) : { response: 0 }),
      showSaveDialog: async () => ({ canceled: false, filePath: ziel }),
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_w, k) => k,
    isMddPath: (p) => /\.mdd[ab]?$/i.test(p),
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: historieAn }),
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: async (_owner, _pfad, alt, neu) => {
      historie.push([alt, neu]);
      return { ok: true };
    },
    saveGuard,
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
  });
  const ev = { sender: { id: 1 } };
  return {
    historie,
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
    speichereUnter: (vorschlag, text) => handlers.get('file:saveAs')(ev, vorschlag, text),
  };
}

// Ersetzt die Exporte von Modulen im Zwischenspeicher, lädt files.js frisch
// gegen sie und stellt danach den Ursprung wieder her (Vorbild `ladeMitErsatz`
// in document-parts-ausbruch.test.js).
function kanalMitErsatz(ersatz) {
  const vorher = new Map();
  for (const p of Object.keys(ersatz)) vorher.set(p, require(p));
  const gesichert = require.cache[PFAD_KANAELE];
  try {
    delete require.cache[PFAD_KANAELE];
    for (const [p, bau] of Object.entries(ersatz)) require.cache[p].exports = bau(vorher.get(p));
    return require(PFAD_KANAELE).registerFilesIpc;
  } finally {
    for (const [p, echt] of vorher) require.cache[p].exports = echt;
    require.cache[PFAD_KANAELE] = gesichert;
  }
}

describe('Speichern über den Baustein (4T-002875)', () => {
  it('AK1: zwei gleichzeitige Speichervorgänge laufen nacheinander, die Historie zeigt die Kette', async () => {
    const datei = path.join(ordner(), 'Notiz.md');
    fs.writeFileSync(datei, 'alt\n', 'utf8');
    const k = kanaele(registerFilesIpc, { historieAn: true });

    // Ohne `expected`: Mit derselben Erwartung meldete der zweite zu Recht
    // einen Konflikt gegen den ersten; hier geht es um das Nacheinander.
    const [a, b] = await Promise.all([k.speichere(datei, 'X\n'), k.speichere(datei, 'Y\n')]);

    expect(a).toMatchObject({ ok: true });
    expect(b).toMatchObject({ ok: true });
    // Welcher zuerst in die Reihe tritt, entscheidet das Ende seines Vorlaufs,
    // nicht die Aufruf-Folge; die Folge der Aufrufe von Hand hält die Reihe im
    // Anzeige-Prozess (`reiheSpeichern`). Belegt wird das Nacheinander.
    expect(k.historie).toHaveLength(2);
    const [[alt1, erster], [alt2, zweiter]] = k.historie;
    expect(alt1).toBe('alt\n');
    expect(new Set([erster, zweiter])).toEqual(new Set(['X\n', 'Y\n']));
    // Liefen beide nebeneinander, läsen beide «alt», und die Kette risse.
    expect(alt2).toBe(erster);
    expect(lies(datei)).toBe(zweiter);
  });

  it('AK3: ein Einschub zwischen Vorlauf und Platz endet als Konflikt, geschrieben ist nichts', async () => {
    const datei = path.join(ordner(), 'Notiz.md');
    fs.writeFileSync(datei, 'alt\n', 'utf8');
    let aufrufe = 0;
    const registrieren = kanalMitErsatz({
      [PFAD_IO]: (echt) => ({
        ...echt,
        readStateForSave: async (p) => {
          aufrufe += 1;
          // Der zweite Aufruf ist das Lesen im Platz; davor schreibt ein anderer.
          if (aufrufe === 2) fs.writeFileSync(datei, 'fremd\n', 'utf8');
          return echt.readStateForSave(p);
        },
      }),
    });
    const k = kanaele(registrieren);

    const r = await k.speichere(datei, 'eigen\n', { expected: 'alt\n' });

    expect(aufrufe).toBe(2);
    expect(r).toMatchObject({ ok: false, reason: 'conflict' });
    expect(lies(datei)).toBe('fremd\n');
  });

  it('AK3: ein Einschub nach dem Lesen im Platz fängt der Vergleich unmittelbar vor dem Schreiben', async () => {
    const datei = path.join(ordner(), 'Notiz.md');
    fs.writeFileSync(datei, 'alt\n', 'utf8');
    let aufrufe = 0;
    const registrieren = kanalMitErsatz({
      [PFAD_IO]: (echt) => ({
        ...echt,
        readStateForSave: async (p) => {
          aufrufe += 1;
          const stand = await echt.readStateForSave(p);
          // Nach dem Lesen im Platz, also nach dem erneuten Vergleich gegen
          // `expected`: Allein der Baustein sieht diesen Einschub.
          if (aufrufe === 2) fs.writeFileSync(datei, 'fremd\n', 'utf8');
          return stand;
        },
      }),
    });
    const k = kanaele(registrieren);

    const r = await k.speichere(datei, 'eigen\n', { expected: 'alt\n' });

    expect(r).toMatchObject({ ok: false, reason: 'conflict', code: 'conflict' });
    expect(lies(datei)).toBe('fremd\n');
  });

  it('AK4: bei einem geteilten Dokument wird kein Teil geschrieben, wenn ein geänderter Folgeteil abweicht', async () => {
    const d = ordner();
    const datei = path.join(d, 'Bericht.md');
    const { text, letzter } = grossesDokument();
    fs.writeFileSync(datei, text, 'utf8');
    // Zuerst über den Kanal teilen; die Teilungs-Frage antwortet «teilen».
    const erste = await kanaele(registerFilesIpc).speichere(datei, text);
    expect(erste).toMatchObject({ ok: true, geteilt: true });
    const geteilt = await readStateForSave(datei);
    expect(geteilt.geteilt).toBe(true);
    const dateien = () =>
      fs
        .readdirSync(d)
        .filter((n) => n.endsWith('.md'))
        .sort();
    const vorher = new Map(dateien().map((n) => [n, lies(path.join(d, n))]));
    expect(vorher.size).toBeGreaterThan(1);

    // Der Anwender ändert den Kopf und den letzten Abschnitt; der letzte liegt
    // in einem Folgeteil. Beide Teile ändern sich also.
    const marke = `## Abschnitt ${letzter}\n\n`;
    const folgeteil = [...vorher].find(([n, t]) => n !== 'Bericht.md' && t.includes(marke))[0];
    const puffer = geteilt.text
      .replace('# Großes Dokument\n\n', '# Großes Dokument\n\nNeu im Kopf.\n\n')
      .replace(marke, `${marke}Neu am Ende.\n\n`);
    const FREMD = `${vorher.get(folgeteil)}Fremd im Folgeteil.\n`;
    let aufrufe = 0;
    const registrieren = kanalMitErsatz({
      [PFAD_IO]: (echt) => ({
        ...echt,
        readStateForSave: async (p) => {
          aufrufe += 1;
          const stand = await echt.readStateForSave(p);
          if (aufrufe === 2) fs.writeFileSync(path.join(d, folgeteil), FREMD, 'utf8');
          return stand;
        },
      }),
    });

    const r = await kanaele(registrieren).speichere(datei, puffer, { expected: geteilt.text });

    expect(r).toMatchObject({ ok: false, reason: 'conflict' });
    // Kein Teil geschrieben: alle wie vorher, der Folgeteil mit dem Einschub.
    expect(dateien()).toEqual([...vorher.keys()]);
    for (const [n, t] of vorher) {
      expect(lies(path.join(d, n))).toBe(n === folgeteil ? FREMD : t);
    }
  });

  it('AK8: ein Teil außerhalb des Ordners kommt mit dem Code `outside-folder` zurück', async () => {
    const d = ordner();
    const datei = path.join(d, 'Bericht.md');
    const { text } = grossesDokument();
    fs.writeFileSync(datei, text, 'utf8');
    await kanaele(registerFilesIpc).speichere(datei, text);
    const geteilt = await readStateForSave(datei);
    // Der Teile-Schreiber meldet diese Abweisung nur in `error`; ohne die
    // Zuordnung zeigte der Dialog den allgemeinen Satz statt «außerhalb».
    const registrieren = kanalMitErsatz({
      [PFAD_IO]: (echt) => ({
        ...echt,
        writeDocumentParts: async () => ({ ok: false, error: 'outside-folder', geschrieben: [] }),
      }),
    });

    const r = await kanaele(registrieren).speichere(datei, `${geteilt.text}Neu.\n`, {
      expected: geteilt.text,
    });

    expect(r).toMatchObject({ ok: false, code: 'outside-folder' });
  });

  it('AK5: Speichern unter liest nach einem Zusammenstoß neu, schreibt und sichert den eingeschobenen Stand', async () => {
    const ziel = path.join(ordner(), 'Ziel.md');
    fs.writeFileSync(ziel, 'alt\n', 'utf8');
    let aufrufe = 0;
    const registrieren = kanalMitErsatz({
      [PFAD_WAECHTER]: (echt) => ({
        ...echt,
        readDiskState: async (p) => {
          aufrufe += 1;
          const stand = await echt.readDiskState(p);
          // Zug 3E-000406: Der erste Aufruf ist der Vorlauf der Rückfrage zur
          // Tabellen-Definition, vor der Reihe; der zweite ist der erste Versuch.
          if (aufrufe === 2) fs.writeFileSync(ziel, 'fremd\n', 'utf8');
          return stand;
        },
      }),
    });
    const k = kanaele(registrieren, { ziel, historieAn: true });

    const r = await k.speichereUnter(ziel, 'eigen\n');

    expect(r).toMatchObject({ ok: true, path: ziel });
    expect(aufrufe).toBe(3);
    expect(lies(ziel)).toBe('eigen\n');
    // Der eingeschobene Stand liegt in der Historie, nicht der zuerst gelesene.
    expect(k.historie).toEqual([['fremd\n', 'eigen\n']]);
  });

  it('AK5: nach drei Zusammenstößen meldet Speichern unter `collision` mit dem Ziel', async () => {
    const ziel = path.join(ordner(), 'Ziel.md');
    fs.writeFileSync(ziel, 'alt\n', 'utf8');
    let aufrufe = 0;
    const registrieren = kanalMitErsatz({
      [PFAD_WAECHTER]: (echt) => ({
        ...echt,
        readDiskState: async (p) => {
          aufrufe += 1;
          const stand = await echt.readDiskState(p);
          // Der erste Aufruf ist der Vorlauf der Rückfrage (Zug 3E-000406).
          if (aufrufe > 1) fs.writeFileSync(ziel, `fremd ${aufrufe - 1}\n`, 'utf8');
          return stand;
        },
      }),
    });
    const k = kanaele(registrieren, { ziel, historieAn: true });

    const r = await k.speichereUnter(ziel, 'eigen\n');

    expect(aufrufe).toBe(4);
    expect(r).toMatchObject({ ok: false, reason: 'collision', code: 'collision', pfad: ziel });
    expect(lies(ziel)).toBe('fremd 3\n');
    expect(k.historie).toEqual([]);
  });

  it('AK6: «belegt» endet in beiden Kanälen ohne Schreiben mit `busy`', async () => {
    const d = ordner();
    const datei = path.join(d, 'Notiz.md');
    const ziel = path.join(d, 'Ziel.md');
    fs.writeFileSync(datei, 'alt\n', 'utf8');
    const verlangt = [];
    reihe.setzeSperrFassung({
      nimmSperren: async (pfade) => {
        verlangt.push(...pfade);
        return { ok: false, reason: 'busy' };
      },
    });
    const k = kanaele(registerFilesIpc, { ziel });

    const s = await k.speichere(datei, 'eigen\n', { expected: 'alt\n' });
    const u = await k.speichereUnter(ziel, 'eigen\n');

    expect(s).toMatchObject({ ok: false, reason: 'busy', code: 'busy' });
    expect(u).toMatchObject({ ok: false, reason: 'busy', code: 'busy', pfad: ziel });
    // Die Sperre wurde je Kanal verlangt, und keiner hat geschrieben.
    expect(verlangt.map((p) => path.basename(p))).toEqual(
      expect.arrayContaining(['Notiz.md', 'Ziel.md']),
    );
    expect(lies(datei)).toBe('alt\n');
    expect(fs.existsSync(ziel)).toBe(false);
  });

  it('AK2: während die Teilungs-Frage offen ist, schreibt ein anderer Weg ohne zu warten', async () => {
    const datei = path.join(ordner(), 'Bericht.md');
    const { text } = grossesDokument();
    fs.writeFileSync(datei, text, 'utf8');
    const FREMD = `${text}Fremder Satz während der Frage.\n`;
    const spur = { anderer: null, fragen: 0 };
    const frage = async () => {
      spur.fragen += 1;
      // Ein Weg wie der Schreibweg der Workflows: Platz, dann verglichen ersetzen.
      // Wartete er auf das Speichern, liefe die Zeitgrenze ab.
      const anderer = reihe.inDerReihe(reihe.mitBegleitdatei(datei), () =>
        reihe.ersetzeVerglichen(datei, FREMD, { erwartet: text }),
      );
      const grenze = new Promise((fertig) => setTimeout(() => fertig({ zeitgrenze: true }), 3000));
      spur.anderer = await Promise.race([anderer, grenze]);
      return { response: 0 }; // «teilen»
    };
    const k = kanaele(registerFilesIpc, { frage });

    const r = await k.speichere(datei, `${text}Eigener Satz.\n`, { expected: text });

    expect(spur.fragen).toBe(1);
    expect(spur.anderer).toMatchObject({ ok: true });
    // Danach meldet das Speichern den Konflikt, und der fremde Satz bleibt.
    expect(r).toMatchObject({ ok: false, reason: 'conflict' });
    expect(lies(datei)).toBe(FREMD);
  });
});

describe('Fehler-Dialog beim Speichern (4T-002875, AK7 und AK8)', () => {
  // Der echte Kanal `dialog:showSaveError` mit dem deutschen Fragment als
  // Sprache; `gezeigt` hält die Optionen des Meldungs-Dialogs fest.
  function fehlerDialog() {
    const handlers = new Map();
    const gezeigt = [];
    registerDialogsIpc((k, fn) => handlers.set(k, fn), {
      app: { getPath: () => os.tmpdir() },
      dialog: {
        showMessageBox: async (_w, optionen) => {
          gezeigt.push(optionen);
          return { response: 0 };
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
      melde: (angabe) => handlers.get('dialog:showSaveError')({ sender: { id: 1 } }, angabe),
    };
  }

  it('AK7: ein Zusammenstoß von Speichern unter erscheint mit Pfad und Satz, nicht als Kennung', async () => {
    const ziel = path.join(ordner(), 'Ziel.md');
    fs.writeFileSync(ziel, 'alt\n', 'utf8');
    const registrieren = kanalMitErsatz({
      [PFAD_WAECHTER]: (echt) => ({
        ...echt,
        readDiskState: async (p) => {
          const stand = await echt.readDiskState(p);
          fs.writeFileSync(ziel, `fremd ${Math.random()}\n`, 'utf8');
          return stand;
        },
      }),
    });
    const r = await kanaele(registrieren, { ziel }).speichereUnter(ziel, 'eigen\n');
    expect(r).toMatchObject({ ok: false, reason: 'collision' });

    const dlg = fehlerDialog();
    // Die Angabe, wie sie `speicherFehlerAngabe` aus dieser Antwort bildet.
    await dlg.melde({ pfad: r.pfad, code: r.code });

    expect(dlg.gezeigt).toHaveLength(1);
    const { detail } = dlg.gezeigt[0];
    expect(detail).toBe(`${ziel}\n${DE['save.writeCollision']}`);
    expect(detail).not.toMatch(/collision/);
  });

  it.each([
    ['EACCES', 'save.error.permission'],
    ['EPERM', 'save.error.permission'],
    ['EROFS', 'save.error.readOnlyMedium'],
    ['ENOSPC', 'save.error.diskFull'],
    ['ENOENT', 'save.error.folderMissing'],
    ['outside-folder', 'save.error.outside'],
    ['outside-area', 'save.error.outside'],
    ['busy', 'save.writeBusy'],
    ['split-failed', 'save.error.general'],
    ['invalid-path', 'save.error.general'],
    ['unknown', 'save.error.general'],
  ])('AK8: Code %s zeigt den Satz und protokolliert den rohen Text', async (code, schluessel) => {
    const pfad = path.join(os.tmpdir(), 'Beispiel.md');
    const ROH = `${code}: roher Text des Betriebssystems`;
    const protokoll = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const dlg = fehlerDialog();
      await dlg.melde({ pfad, code, roh: ROH });

      const { detail } = dlg.gezeigt[0];
      expect(DE[schluessel]).toBeTruthy();
      expect(detail).toBe(`${pfad}\n${DE[schluessel]}`);
      expect(detail).not.toContain(code);
      expect(detail).not.toContain('roher Text');
      expect(protokoll).toHaveBeenCalledTimes(1);
      expect(protokoll.mock.calls[0]).toContain(ROH);
    } finally {
      protokoll.mockRestore();
    }
  });

  it('AK8: der Satz des Definitions-Schutzes geht dem Satz zum Code vor', async () => {
    const dlg = fehlerDialog();
    await dlg.melde({ pfad: 'C:\\A\\b.md', code: 'define', satz: 'Abgewiesen: Rolle ohne Recht.' });
    expect(dlg.gezeigt[0].detail).toBe('C:\\A\\b.md\nAbgewiesen: Rolle ohne Recht.');
  });
});
