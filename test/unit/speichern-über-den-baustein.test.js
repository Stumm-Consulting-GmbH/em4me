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
const { bestimmeZiel } = require('../../src/main/ipc/speichern-unter-ziel.js');
const fsPromises = require('node:fs/promises');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { DOKUMENT_SCHWELLE } = require('../../src/shared/document-split.js');
const { readPartLine } = require('../../src/shared/document-parts.js');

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
function grossesDokument(faktor = 1.2) {
  const absatz = `${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(40)}\n`;
  const teile = ['# Großes Dokument\n\n'];
  let i = 0;
  while (teile.join('').length < DOKUMENT_SCHWELLE * faktor) {
    i += 1;
    teile.push(`## Abschnitt ${i}\n\n`);
    for (let k = 0; k < 10; k++) teile.push(absatz, '\n');
  }
  return { text: teile.join(''), letzter: i };
}

// Die Kanäle mit nachgebauten Dialogen. `frage` ist die Teilungs-Frage bzw.
// jede Meldung, `ziel` die Wahl im Speichern-Dialog (eine Liste gilt der Reihe
// nach, danach bricht der Anwender ab); `historie` hält jeden
// Aufruf von `recordMddOnSave` als Paar aus altem und neuem Stand fest.
function kanaele(registrieren, { frage, ziel, historieAn = false, checkTarget } = {}) {
  const handlers = new Map();
  const historie = [];
  registrieren((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async (_owner, optionen) => (frage ? frage(optionen) : { response: 0 }),
      showSaveDialog: async () => {
        if (!Array.isArray(ziel)) return { canceled: false, filePath: ziel };
        return ziel.length ? { canceled: false, filePath: ziel.shift() } : { canceled: true };
      },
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
    checkTarget,
  });
  const ev = { sender: { id: 1 } };
  return {
    historie,
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
    speichereUnter: (vorschlag, text, opts) =>
      handlers.get('file:saveAs')(ev, vorschlag, text, undefined, opts),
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

// 4T-003181 (Epic 3E-000492): «Speichern unter» eines geteilten Dokuments. Der
// Text im Reiter trägt die Zuordnungs-Zeile des Originals; ging sie mit in die
// neue Datei, war diese ein Zeiger auf das Original und überschrieb es beim
// nächsten Speichern. Die Fälle der Vorarbeit samt den weiteren Wegen stehen in
// test/unit/speichern-unter-geteiltes-dokument.test.js; hier stehen die Fälle
// des Lösungsansatzes am Kanal, dazu der Abgleich mit dem zuletzt gelesenen
// Stand, wenn das Ziel das Dokument selbst ist.
describe('«Speichern unter» eines geteilten Dokuments (4T-003181)', () => {
  const dateien = (d) =>
    new Map(
      fs
        .readdirSync(d)
        .sort()
        .map((n) => [n, lies(path.join(d, n))]),
    );
  const geaendert = (vorher, d) => {
    const jetzt = dateien(d);
    return [...new Set([...vorher.keys(), ...jetzt.keys()])].filter(
      (n) => vorher.get(n) !== jetzt.get(n),
    );
  };

  // Teilt ein Dokument über den Kanal und liefert den Text, wie ihn der Reiter
  // nach dem Öffnen hält (mit Zuordnungs-Zeile).
  // Mindestens drei Dateien: Fehlt die mittlere, ist die Lücke erkennbar; ein
  // fehlender letzter Teil ist von einem kürzeren Dokument nicht zu unterscheiden.
  async function geteilt(d, name) {
    const datei = path.join(d, `${name}.md`);
    const { text } = grossesDokument(2.5);
    fs.writeFileSync(datei, text, 'utf8');
    expect(await kanaele(registerFilesIpc).speichere(datei, text)).toMatchObject({ geteilt: true });
    expect(fs.existsSync(path.join(d, `${name}•part-00003.md`))).toBe(true);
    const stand = await readStateForSave(datei);
    expect(readPartLine(stand.text)).not.toBe(null);
    return { datei, puffer: stand.text };
  }

  it('AK2: Ziel gleich eigene Kopf-Datei wirkt wie Speichern, der Text steht danach einmal darin', async () => {
    const d = ordner();
    const { datei, puffer } = await geteilt(d, 'Bericht');
    const neu = `${puffer}Nachtrag.\n`;

    const r = await kanaele(registerFilesIpc, { ziel: datei }).speichereUnter(datei, neu, {
      expected: puffer,
    });

    expect(r).toMatchObject({ ok: true, geteilt: true });
    expect((await readStateForSave(datei)).text).toBe(neu);
  });

  it('AK2: Ziel gleich eigene Kopf-Datei gleicht mit dem zuletzt gelesenen Stand ab', async () => {
    const d = ordner();
    const { datei, puffer } = await geteilt(d, 'Bericht');
    const vorher = dateien(d);

    const r = await kanaele(registerFilesIpc, { ziel: datei }).speichereUnter(
      datei,
      `${puffer}Nachtrag.\n`,
      { expected: `${puffer}Veraltet.\n` },
    );

    // Die Kennung sagt dem Fenster, dass der Speicher-Weg mit seiner
    // Konflikt-Frage zuständig ist; geschrieben ist nichts.
    expect(r).toMatchObject({ ok: false, reason: 'conflict', eigenesZiel: true, pfad: datei });
    expect(geaendert(vorher, d)).toEqual([]);
  });

  it('AK1: ein neuer Name im selben Ordner ergibt eine eigenständige Datei, das Original bleibt', async () => {
    const d = ordner();
    const { datei, puffer } = await geteilt(d, 'Bericht');
    const vorher = dateien(d);
    const kopie = path.join(d, 'Kopie.md');

    const r = await kanaele(registerFilesIpc, { ziel: kopie }).speichereUnter(datei, puffer);

    expect(r).toMatchObject({ ok: true, path: kopie });
    // Der geschriebene Text kommt zurück, damit der Reiter ihn übernimmt: der
    // ganze Text ohne die Zuordnungs-Zeile.
    expect(readPartLine(r.content)).toBe(null);
    expect(r.content.length).toBeGreaterThan(DOKUMENT_SCHWELLE);
    expect(lies(kopie)).toBe(r.content);
    expect(geaendert(vorher, d)).toEqual(['Kopie.md']);
  });

  it('AK5: der Kopf eines fremden geteilten Dokuments wird nicht ersetzt, der Dialog öffnet erneut', async () => {
    const d = ordner();
    const { datei, puffer } = await geteilt(d, 'Bericht');
    const fremd = await geteilt(d, 'Zweites');
    const vorher = dateien(d);
    const meldungen = [];
    const k = kanaele(registerFilesIpc, {
      ziel: [fremd.datei],
      frage: (optionen) => {
        meldungen.push(optionen.message);
        return { response: 0 };
      },
    });

    const r = await k.speichereUnter(datei, puffer);

    // Nach der Meldung steht der Dialog wieder offen; hier bricht der Anwender ab.
    expect(r).toMatchObject({ ok: false, canceled: true });
    expect(meldungen).toEqual(['statusbar.saveAsForeignSplit']);
    expect(geaendert(vorher, d)).toEqual([]);
  });

  it('AK3 und AK4: fehlt ein Teil, weist das eigene Dokument ab, ein neuer Name sichert den ganzen Text', async () => {
    const d = ordner();
    const { datei, puffer } = await geteilt(d, 'Bericht');
    fs.rmSync(path.join(d, 'Bericht•part-00002.md'));
    const vorher = dateien(d);

    const eigen = await kanaele(registerFilesIpc, { ziel: datei }).speichereUnter(datei, puffer, {
      expected: puffer,
    });

    expect(eigen).toMatchObject({ ok: false, reason: 'partsMissing', fehlend: [2] });
    expect(geaendert(vorher, d)).toEqual([]);

    // Der Rettungsweg: Der Reiter hält den ganzen Text, ein anderes Ziel nimmt
    // ihn als eigenständiges Dokument auf.
    const kopie = path.join(d, 'Gerettet.md');
    const frei = await kanaele(registerFilesIpc, { ziel: kopie }).speichereUnter(datei, puffer);

    expect(frei).toMatchObject({ ok: true, path: kopie });
    expect(readPartLine(lies(kopie))).toBe(null);
    expect(lies(kopie)).toBe(frei.content);
    expect(geaendert(vorher, d)).toEqual(['Gerettet.md']);
  });

  // Sicherheits-Review des Bündels 3E-000492, Runde 1, Hinweis 1: Den Pfad der
  // Quelle nennt das Anzeige-Fenster. Der Hauptprozess liest sie nur innerhalb
  // der Lese-Grenze des Fensters und nicht in einem geschützten Ordner; sonst
  // gilt sie als unbekannt, und das Ziel ist «fremd».
  it('eine Quelle außerhalb der Lese-Grenze wird nicht gelesen', async () => {
    const d = ordner();
    const { datei, puffer } = await geteilt(d, 'Bericht');
    const quelle = await geteilt(d, 'Zweites');
    const fenster = { id: 7 };
    const gefragt = [];
    const grenze = (innen) => ({
      owner: fenster,
      liegtInLeseGrenze: async (owner, pfad) => {
        gefragt.push([owner, pfad]);
        return innen;
      },
    });
    const gelesen = vi.spyOn(fsPromises, 'readFile');
    const vonQuelle = () =>
      gelesen.mock.calls.filter(([p]) => path.basename(String(p)).startsWith('Zweites'));
    try {
      // Gegenprobe: Innerhalb der Grenze wird die Quelle gelesen.
      expect(await bestimmeZiel(quelle.datei, datei, puffer, grenze(true))).toEqual({
        art: 'fremd',
      });
      expect(vonQuelle().length).toBeGreaterThan(0);
      expect(gefragt).toEqual([[fenster, quelle.datei]]);

      gelesen.mockClear();
      expect(await bestimmeZiel(quelle.datei, datei, puffer, grenze(false))).toEqual({
        art: 'fremd',
      });
      expect(vonQuelle()).toEqual([]);

      // Ohne Grenz-Prüfung wird nicht gelesen.
      gelesen.mockClear();
      expect(await bestimmeZiel(quelle.datei, datei, puffer)).toEqual({ art: 'fremd' });
      expect(vonQuelle()).toEqual([]);
    } finally {
      gelesen.mockRestore();
    }
  });

  it('das eigene Dokument gilt nur mit bestandener Grenz-Prüfung als eigen', async () => {
    const d = ordner();
    const { datei, puffer } = await geteilt(d, 'Bericht');
    const innen = { owner: null, liegtInLeseGrenze: async () => true };
    const aussen = { owner: null, liegtInLeseGrenze: async () => false };
    const gefragt = [];
    const geschuetzt = {
      ...innen,
      checkTarget: async (...angaben) => {
        gefragt.push(angaben);
        return { ok: false, error: 'guard:protectedFolder' };
      },
    };

    expect(await bestimmeZiel(datei, datei, puffer, innen)).toEqual({ art: 'eigen' });
    expect(await bestimmeZiel(datei, datei, puffer, aussen)).toEqual({ art: 'fremd' });
    expect(await bestimmeZiel(datei, datei, puffer, geschuetzt)).toEqual({ art: 'fremd' });
    expect(gefragt).toEqual([['file:saveAs', datei, 'read']]);
  });

  it('am Kanal: eine Quelle in einem geschützten Ordner macht das eigene Dokument nicht beschreibbar', async () => {
    const d = ordner();
    const { datei, puffer } = await geteilt(d, 'Bericht');
    const vorher = dateien(d);
    const meldungen = [];
    const k = kanaele(registerFilesIpc, {
      ziel: [datei],
      frage: (optionen) => {
        meldungen.push(optionen.message);
        return { response: 0 };
      },
      // Das Ziel ist frei, das Lesen der Quelle weist die Prüfung ab.
      checkTarget: async (_kanal, _pfad, umfang) =>
        umfang === 'read' ? { ok: false, error: 'guard:protectedFolder' } : null,
    });

    const r = await k.speichereUnter(datei, `${puffer}Nachtrag.\n`, { expected: puffer });

    expect(r).toMatchObject({ ok: false, canceled: true });
    expect(meldungen).toEqual(['statusbar.saveAsForeignSplit']);
    expect(geaendert(vorher, d)).toEqual([]);
  });
});
