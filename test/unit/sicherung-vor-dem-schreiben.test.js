// 4T-003504 (Story 4S-000786): Vor dem Überschreiben gelingt die Sicherung,
// sonst wird nicht geschrieben.
//
// Zwei Wege sagen dem Anwender zu, dass der alte Stand in der Historie liegt:
// «Eigene Version behalten» nach einem Zusammenstoß und jedes Schreiben, das
// mehr als eine Datei eines geteilten Dokuments berührt. Lässt sich die
// Begleitdatei nicht schreiben, endet das Speichern vor dem ersten Schreiben mit
// `reason: 'sicherung'`, und dem Grund. Geprüft wird an
// den echten Kanälen `file:read` und `file:save` mit echter Historie und echtem
// Dateisystem, dazu der Schreibweg der Workflows. Ersetzt sind Fenster,
// Dialoge und Einstellungs-Speicher.
//
// Die Fälle mit einer fremden Datei-Sperre laufen nur unter Windows: Linux
// kennt keine Sperre, die ein anderes Programm am Lesen oder Ersetzen hindert.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { AUFRAEUM_ZEITLIMIT, PROZESS_ZEITLIMIT } from '../zeitlimits.js';

// Die Datei-Sperre der Windows-Fälle hält ein eigener Prozess.
vi.setConfig({ testTimeout: PROZESS_ZEITLIMIT, hookTimeout: AUFRAEUM_ZEITLIMIT });

const require = createRequire(import.meta.url);
const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const { registerDialogsIpc } = require('../../src/main/ipc/dialogs.js');
const { createMddHistory, sicherungsGrund } = require('../../src/main/documents/mdd-history.js');
const mddStore = require('../../src/main/documents/mdd-store.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { writePartLine, PART_SEP, PART_INFIX } = require('../../src/shared/document-parts.js');
const {
  createPlattenSchreibweg,
} = require('../../src/main/workflows/workflow-platten-schreibweg.js');

const { createAufgabenZeileSchreiben } = require('../../src/main/ipc/aufgaben-zeile-schreiben.js');

const WINDOWS = process.platform === 'win32';
// Wer mit allen Rechten läuft (Container), den hält kein Schreibschutz auf.
const SCHREIBSCHUTZ_WIRKT = WINDOWS || (process.getuid && process.getuid() !== 0);

const ordner = [];
const danach = [];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  for (const schritt of danach.splice(0)) await schritt();
  vi.restoreAllMocks();
  reihe._ruecksetzenFuerPruefungen();
  for (const d of ordner.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');
const heil = () => mddStore.serializeContainer(mddStore.emptyContainer());
const mddVon = (md) => md.replace(/\.md$/, '.mdd');

function wurzel() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-sicherung-'));
  ordner.push(d);
  return d;
}

// Die Fassungen, die der Anwender in der Historie abrufen kann.
function fassungen(md) {
  const { history } = mddStore.parseContainer(lies(mddVon(md))).container;
  if (!history || !history.packets) return [];
  const alle = [];
  for (let s = -1; s < history.packets.length; s++) {
    alle.push(mddStore.reconstructRevision(history, s));
  }
  return alle;
}

function welt({ historie = false } = {}) {
  const kanaele = new Map();
  const handle = (kanal, fn) => kanaele.set(kanal, fn);
  const meldungen = [];
  const kaesten = [];
  let antwort = 0;
  const store = { get: (k, v) => (k === 'historyEnabled' ? historie : v) };
  const fenster = {
    id: 1,
    isDestroyed: () => false,
    webContents: { send: (kanal, nutz) => meldungen.push({ kanal, nutz }) },
  };
  const api = createMddHistory({
    getStore: () => store,
    areaOfWindow: () => null,
    readAreaHistoryDefault: async () => undefined,
  });
  const dialog = {
    showMessageBox: async (_w, o) => {
      kaesten.push(o);
      return { response: antwort };
    },
    showSaveDialog: async () => ({ canceled: true }),
  };
  const gemeinsam = {
    senderWindow: () => fenster,
    areaOfWindow: () => null,
    dialog,
    tForWindow: (_w, k) => k,
    getStore: () => store,
  };
  registerFilesIpc(handle, {
    ...gemeinsam,
    ...api,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    saveGuard,
    pushRecent: () => {},
    readAreaLinks: async () => [],
  });
  registerDialogsIpc(handle, gemeinsam);
  return {
    historie: api,
    fenster,
    kaesten,
    defekte: () => meldungen.filter((m) => m.kanal === 'mdd:defect'),
    antworte: (n) => {
      antwort = n;
    },
    ruf: (kanal, ...args) => kanaele.get(kanal)({ sender: { id: 1 } }, ...args),
  };
}

// Groß genug, dass ein geteiltes Dokument beim Speichern seine Teile behält.
const FUELL = Array.from(
  { length: 12000 },
  (_, i) => `Zeile ${i} mit etwas Text, damit der Teil groß bleibt.\n`,
).join('');

function legeUngeteilt(d) {
  const kopf = path.join(d, 'Doku.md');
  fs.writeFileSync(kopf, '# Doku\n\neins\n\nALTSTAND\n');
  return { kopf, ziel: kopf, dateien: [kopf] };
}

function legeGeteilt(d) {
  const dateien = ['# Gross\n\neins\n' + FUELL, '## Zwei\n\nALTSTAND\n' + FUELL].map((rumpf, i) => {
    const name =
      i === 0 ? 'Gross' : `Gross${PART_SEP}${PART_INFIX}${String(i + 1).padStart(5, '0')}`;
    const p = path.join(d, `${name}.md`);
    fs.writeFileSync(p, writePartLine(rumpf, { index: i + 1, base: 'Gross' }).text);
    return p;
  });
  return { kopf: dateien[0], ziel: dateien[1], dateien };
}

// Ein anderes Programm hält die Datei offen: `None` verbietet auch das Lesen,
// `Read` nur das Ersetzen. Liefert die Freigabe.
async function sperre(p, share) {
  const kommando =
    `$f=[IO.File]::Open('${p}','Open','Read','${share}'); [Console]::Out.WriteLine('zu'); ` +
    '[Console]::In.ReadLine() | Out-Null; $f.Close()';
  const kind = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', kommando], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  await new Promise((fertig, fehler) => {
    kind.stdout.once('data', fertig);
    kind.once('exit', () => fehler(new Error('Sperre fehlgeschlagen')));
  });
  let offen = true;
  const frei = () =>
    new Promise((fertig) => {
      if (!offen) return fertig();
      offen = false;
      kind.once('exit', () => fertig());
      kind.stdin.end('\n');
    });
  danach.push(frei);
  return frei;
}

const LAGEN = [
  { name: 'beschädigt', grund: 'defekt', stelle: async (m) => fs.writeFileSync(m, '{kaputt') },
  {
    // Lesbar als Datei, aber der Historie fehlt der Anfang: Der Fehler kommt
    // ohne Code des Dateisystems.
    name: 'mit lückenhafter Historie',
    grund: 'defekt',
    stelle: async (m) => {
      const c = mddStore.emptyContainer();
      c.history.anchors.push({ ts: '2026-01-01T00:00:00Z', baseSeq: 9, text: '', hash: 'x' });
      c.history.packets.push({ ts: '2026-01-01T00:00:00Z', ops: [], hashAfter: 'x' });
      fs.writeFileSync(m, mddStore.serializeContainer(c));
    },
  },
  {
    name: 'schreibgeschützt',
    grund: 'gesperrt',
    geht: SCHREIBSCHUTZ_WIRKT && WINDOWS,
    stelle: async (m) => {
      fs.writeFileSync(m, heil());
      fs.chmodSync(m, 0o444);
      danach.push(async () => fs.chmodSync(m, 0o666));
    },
  },
  {
    name: 'fremd gesperrt, nicht lesbar',
    grund: 'gesperrt',
    geht: WINDOWS,
    stelle: async (m) => {
      fs.writeFileSync(m, heil());
      return sperre(m, 'None');
    },
  },
  {
    name: 'fremd gesperrt, nur lesbar',
    grund: 'gesperrt',
    geht: WINDOWS,
    stelle: async (m) => {
      fs.writeFileSync(m, heil());
      return sperre(m, 'Read');
    },
  },
];

const ARTEN = [
  { art: 'ohne Teile', lege: legeUngeteilt },
  { art: 'mit Teilen', lege: legeGeteilt },
];

// Der Ablauf nach einer fremden Änderung bis vor «Eigene Version behalten».
async function bisZumKonflikt(w, dok) {
  const gelesen = (await w.ruf('file:read', dok.kopf)).content;
  fs.writeFileSync(dok.ziel, lies(dok.ziel).replace('ALTSTAND', 'FREMDSTAND'));
  const eigen = gelesen.replace('ALTSTAND', 'EIGEN');
  const konflikt = await w.ruf('file:save', dok.kopf, eigen, { expected: gelesen });
  expect(konflikt.reason).toBe('conflict');
  return { eigen, erzwungen: { expected: konflikt.vorgefunden, force: true } };
}

describe.each(ARTEN)('«Eigene Version behalten», Dokument $art', ({ lege }) => {
  describe.each([false, true])('Historie eingeschaltet: %s', (historie) => {
    it('Gegenprobe: gelingt die Sicherung, wird geschrieben, und die fremde Fassung ist abrufbar', async () => {
      const w = welt({ historie });
      const dok = lege(wurzel());
      const { eigen, erzwungen } = await bisZumKonflikt(w, dok);
      const r = await w.ruf('file:save', dok.kopf, eigen, erzwungen);
      expect(r).toMatchObject({ ok: true, gesichert: true });
      expect(lies(dok.ziel)).toContain('EIGEN');
      expect(fassungen(dok.kopf).some((f) => f.includes('FREMDSTAND'))).toBe(true);
    });

    for (const lage of LAGEN) {
      it.skipIf(lage.geht === false)(`Begleitdatei ${lage.name}: nichts geschrieben`, async () => {
        const w = welt({ historie });
        const dok = lege(wurzel());
        const { eigen, erzwungen } = await bisZumKonflikt(w, dok);
        await lage.stelle(mddVon(dok.kopf));
        const vorher = dok.dateien.map(lies);
        const r = await w.ruf('file:save', dok.kopf, eigen, erzwungen);
        expect(r).toMatchObject({
          ok: false,
          reason: 'sicherung',
          grund: lage.grund,
          fremd: true,
        });
        expect(r.gesichert).toBeFalsy();
        expect(dok.dateien.map(lies)).toEqual(vorher);
      });
    }

    it('Ausweg «Ohne Sicherung speichern»: geschrieben, aber nicht als gesichert gemeldet', async () => {
      const w = welt({ historie });
      const dok = lege(wurzel());
      const { eigen, erzwungen } = await bisZumKonflikt(w, dok);
      fs.writeFileSync(mddVon(dok.kopf), '{kaputt');
      await w.ruf('file:save', dok.kopf, eigen, erzwungen);
      const r = await w.ruf('file:save', dok.kopf, eigen, { ...erzwungen, ohneSicherung: true });
      expect(r).toMatchObject({ ok: true, gesichert: false });
      expect(lies(dok.ziel)).toContain('EIGEN');
      expect(lies(mddVon(dok.kopf))).toBe('{kaputt');
    });

    // Sicherheits-Review: Scheitert nach «Ohne Sicherung speichern» auch der
    // Eintrag nach dem Schreiben, folgt keine zweite Meldung, und keine
    // Antwort behauptet eine Sicherung.
    for (const lage of LAGEN) {
      it.skipIf(lage.geht === false)(
        `«Ohne Sicherung speichern», Begleitdatei weiter ${lage.name}: ein Hinweis, keine Sicherung behauptet`,
        async () => {
          const w = welt({ historie });
          const dok = lege(wurzel());
          const { eigen, erzwungen } = await bisZumKonflikt(w, dok);
          await lage.stelle(mddVon(dok.kopf));
          await w.ruf('file:save', dok.kopf, eigen, erzwungen);
          expect(w.defekte()).toHaveLength(1);
          const r = await w.ruf('file:save', dok.kopf, eigen, {
            ...erzwungen,
            ohneSicherung: true,
          });
          expect(r).toMatchObject({ ok: true, gesichert: false });
          expect(lies(dok.ziel)).toContain('EIGEN');
          expect(w.defekte()).toHaveLength(1);
        },
        // Bis zu zwei Versuche an einer gesperrten Begleitdatei, je mehrere Sekunden.
        30000,
      );
    }
  });
});

describe('Erholung nach einem Fehlschlag', () => {
  it('Ist die Begleitdatei wieder heil, gelingt die Sicherung, und die Protokollierung läuft weiter', async () => {
    const w = welt({ historie: true });
    const dok = legeUngeteilt(wurzel());
    const { eigen, erzwungen } = await bisZumKonflikt(w, dok);
    fs.writeFileSync(mddVon(dok.kopf), '{kaputt');
    expect((await w.ruf('file:save', dok.kopf, eigen, erzwungen)).reason).toBe('sicherung');
    fs.writeFileSync(mddVon(dok.kopf), heil());

    const r = await w.ruf('file:save', dok.kopf, eigen, erzwungen);
    expect(r).toMatchObject({ ok: true, gesichert: true });
    expect(fassungen(dok.kopf).some((f) => f.includes('FREMDSTAND'))).toBe(true);
    expect(w.historie.mddSuspendedPaths.size).toBe(0);

    // Auch das gewöhnliche Speichern protokolliert wieder.
    await w.ruf('file:save', dok.kopf, `${eigen}danach\n`, { expected: eigen });
    expect(fassungen(dok.kopf).at(-1)).toContain('danach');
  });

  it.skipIf(!WINDOWS)('Löst sich die fremde Sperre, gelingt das nächste Speichern', async () => {
    const w = welt();
    const dok = legeUngeteilt(wurzel());
    const { eigen, erzwungen } = await bisZumKonflikt(w, dok);
    fs.writeFileSync(mddVon(dok.kopf), heil());
    const frei = await sperre(mddVon(dok.kopf), 'None');
    expect((await w.ruf('file:save', dok.kopf, eigen, erzwungen)).reason).toBe('sicherung');
    await frei();
    const r = await w.ruf('file:save', dok.kopf, eigen, erzwungen);
    expect(r).toMatchObject({ ok: true, gesichert: true });
    expect(fassungen(dok.kopf).some((f) => f.includes('FREMDSTAND'))).toBe(true);
  });

  it('Wiederholte Fehlschläge melden die beschädigte Begleitdatei nur einmal', async () => {
    const w = welt();
    const dok = legeUngeteilt(wurzel());
    const { eigen, erzwungen } = await bisZumKonflikt(w, dok);
    fs.writeFileSync(mddVon(dok.kopf), '{kaputt');
    await w.ruf('file:save', dok.kopf, eigen, erzwungen);
    await w.ruf('file:save', dok.kopf, eigen, erzwungen);
    expect(w.defekte()).toHaveLength(1);
  });

  it('Ausgesetzt bleibt ausgesetzt, solange nur gewöhnlich gespeichert wird', async () => {
    const w = welt({ historie: true });
    const dok = legeUngeteilt(wurzel());
    fs.writeFileSync(mddVon(dok.kopf), '{kaputt');
    const gelesen = (await w.ruf('file:read', dok.kopf)).content;
    const r = await w.ruf('file:save', dok.kopf, `${gelesen}mehr\n`, { expected: gelesen });
    expect(r).toMatchObject({ ok: true, gesichert: false });
    expect(lies(mddVon(dok.kopf))).toBe('{kaputt');
    expect(w.historie.mddSuspendedPaths.size).toBe(1);
  });
});

describe('Speichern, das mehrere Teile ändert', () => {
  const beideTeile = (text) => text.replace('eins', 'zwo').replace('ALTSTAND', 'EIGEN');

  describe.each([false, true])('Historie eingeschaltet: %s', (historie) => {
    for (const lage of LAGEN) {
      it.skipIf(lage.geht === false)(
        `Begleitdatei ${lage.name}: kein Teil geschrieben`,
        async () => {
          const w = welt({ historie });
          const dok = legeGeteilt(wurzel());
          const gelesen = (await w.ruf('file:read', dok.kopf)).content;
          await lage.stelle(mddVon(dok.kopf));
          const vorher = dok.dateien.map(lies);
          const r = await w.ruf('file:save', dok.kopf, beideTeile(gelesen), { expected: gelesen });
          expect(r).toMatchObject({
            ok: false,
            reason: 'sicherung',
            grund: lage.grund,
            fremd: false,
          });
          expect(dok.dateien.map(lies)).toEqual(vorher);
        },
      );
    }

    it('Ein einzelner geänderter Teil braucht keine Sicherung', async () => {
      const w = welt({ historie });
      const dok = legeGeteilt(wurzel());
      const gelesen = (await w.ruf('file:read', dok.kopf)).content;
      fs.writeFileSync(mddVon(dok.kopf), '{kaputt');
      const neu = gelesen.replace('ALTSTAND', 'EIGEN');
      expect((await w.ruf('file:save', dok.kopf, neu, { expected: gelesen })).ok).toBe(true);
      expect(lies(dok.ziel)).toContain('EIGEN');
    });

    it('Gelingt die Sicherung, steht der alte Gesamt-Stand in der Historie', async () => {
      const w = welt({ historie });
      const dok = legeGeteilt(wurzel());
      const gelesen = (await w.ruf('file:read', dok.kopf)).content;
      const r = await w.ruf('file:save', dok.kopf, beideTeile(gelesen), { expected: gelesen });
      expect(r).toMatchObject({ ok: true, gesichert: false });
      expect(fassungen(dok.kopf)[0]).toContain('ALTSTAND');
    });
  });

  it('Die Sicherung lässt das offene Änderungspaket der Historie bestehen', async () => {
    const w = welt({ historie: true });
    const dok = legeGeteilt(wurzel());
    const gelesen = (await w.ruf('file:read', dok.kopf)).content;
    const erster = beideTeile(gelesen);
    expect((await w.ruf('file:save', dok.kopf, erster, { expected: gelesen })).ok).toBe(true);
    const zweiter = erster.replace('zwo', 'drei').replace('EIGEN', 'NOCHMAL');
    expect((await w.ruf('file:save', dok.kopf, zweiter, { expected: erster })).ok).toBe(true);
    // Zwei Speicherungen kurz nacheinander bleiben ein Paket, wie ohne Teile.
    const { history } = mddStore.parseContainer(lies(mddVon(dok.kopf))).container;
    expect(history.packets).toHaveLength(1);
    expect(fassungen(dok.kopf).at(-1)).toContain('NOCHMAL');
  });

  it('Ausweg «Ohne Sicherung speichern»: alle Teile geschrieben', async () => {
    const w = welt();
    const dok = legeGeteilt(wurzel());
    const gelesen = (await w.ruf('file:read', dok.kopf)).content;
    fs.writeFileSync(mddVon(dok.kopf), '{kaputt');
    const r = await w.ruf('file:save', dok.kopf, beideTeile(gelesen), {
      expected: gelesen,
      ohneSicherung: true,
    });
    expect(r).toMatchObject({ ok: true, gesichert: false });
    const ganz = dok.dateien.map(lies).join('');
    expect(ganz).toContain('zwo');
    expect(ganz).toContain('EIGEN');
  });

  it('Im Hintergrund gilt der Ausweg nie', async () => {
    const w = welt();
    const dok = legeGeteilt(wurzel());
    const gelesen = (await w.ruf('file:read', dok.kopf)).content;
    fs.writeFileSync(mddVon(dok.kopf), '{kaputt');
    const vorher = dok.dateien.map(lies);
    const r = await w.ruf('file:save', dok.kopf, beideTeile(gelesen), {
      expected: gelesen,
      hintergrund: true,
      ohneSicherung: true,
    });
    expect(r.reason).toBe('sicherung');
    expect(dok.dateien.map(lies)).toEqual(vorher);
  });
});

describe('Schreibweg der Workflows', () => {
  function weg(w, historie) {
    return createPlattenSchreibweg({
      resolveHistoryFor: async () => ({ effective: historie }),
      recordMddOnSave: w.historie.recordMddOnSave,
      meldeDateiAenderung: () => 0,
    });
  }

  describe.each([false, true])('Historie eingeschaltet: %s', (historie) => {
    it.each([
      ['beschädigt', 'defekt', async (m) => fs.writeFileSync(m, '{kaputt')],
      ...(WINDOWS
        ? [
            [
              'fremd gesperrt',
              'gesperrt',
              async (m) => {
                fs.writeFileSync(m, heil());
                await sperre(m, 'None');
              },
            ],
          ]
        : []),
    ])(
      'Begleitdatei %s: Fehlschlag mit Grund, kein Teil geschrieben',
      async (_n, grund, stelle) => {
        const d = wurzel();
        const w = welt({ historie });
        const dok = legeGeteilt(d);
        await stelle(mddVon(dok.kopf));
        const vorher = dok.dateien.map(lies);
        const r = await weg(w, historie).schreibeBearbeitung(
          { owner: w.fenster, root: d },
          { abs: dok.kopf, rel: 'Gross.md' },
          { op: 'replace', search: 'Zeile 7 mit', replacement: 'Reihe 7 mit' },
        );
        expect(r.ok).toBe(false);
        expect(r).toMatchObject({ code: `backupFailed-${grund}`, detail: { path: 'Gross.md' } });
        expect(dok.dateien.map(lies)).toEqual(vorher);
      },
    );
  });
});

describe('Dialog «Sicherung nicht möglich»', () => {
  it.each([
    [0, 'saveAs'],
    [1, 'ohne'],
    [2, 'cancel'],
  ])('Knopf %i liefert %s', async (antwort, erwartet) => {
    const w = welt();
    w.antworte(antwort);
    const angabe = { pfad: 'C:\\Doku.md', grund: 'gesperrt', fremd: false };
    expect(await w.ruf('dialog:showBackupFailed', angabe)).toBe(erwartet);
    const kasten = w.kaesten[0];
    expect(kasten.buttons).toEqual([
      'save.backupFailedSaveAs',
      'save.backupFailedWithout',
      'save.backupFailedCancel',
    ]);
    expect(kasten).toMatchObject({ defaultId: 0, cancelId: 2, noLink: true });
    expect(kasten.message).toBe('save.backupFailed.gesperrt');
    expect(kasten.detail).toContain('C:\\Doku.md');
    expect(kasten.detail).not.toContain('save.backupFailedForeign');
  });

  it('Nach einer fremden Änderung nennt er den Verlust der fremden Fassung', async () => {
    const w = welt();
    await w.ruf('dialog:showBackupFailed', { pfad: 'x.md', grund: 'defekt', fremd: true });
    expect(w.kaesten[0].message).toBe('save.backupFailed.defekt');
    expect(w.kaesten[0].detail).toContain('save.backupFailedForeign');
  });

  it('Ein unbekannter Grund bekommt den allgemeinen Satz', async () => {
    const w = welt();
    await w.ruf('dialog:showBackupFailed', { pfad: 'x.md', grund: '__proto__' });
    expect(w.kaesten[0].message).toBe('save.backupFailed.sonstig');
  });
});

// Mit 4T-003504 aus dialogs.js nach speicher-rueckfragen.js umgezogen; Text,
// Knöpfe, Vorgabe und Rückgabewert bleiben, wie sie waren.
describe('Dialog «Ordner des Bereichs fehlt»', () => {
  it.each([
    [0, 'retry'],
    [1, 'saveAs'],
    [2, 'cancel'],
    [7, 'cancel'],
  ])('Knopf %i liefert %s', async (antwort, erwartet) => {
    const w = welt();
    w.antworte(antwort);
    expect(await w.ruf('dialog:showAreaMissing', { pfad: 'C:\\Doku.md' })).toBe(erwartet);
    expect(w.kaesten).toEqual([
      {
        type: 'warning',
        title: 'save.areaMissingTitle',
        message: 'save.areaMissingMessage',
        detail: 'C:\\Doku.md',
        buttons: ['save.areaMissingRetry', 'save.areaMissingSaveAs', 'save.areaMissingCancel'],
        defaultId: 1,
        cancelId: 2,
        noLink: true,
      },
    ]);
  });

  it('Eine Angabe ohne Pfad zeigt keinen Pfad', async () => {
    const w = welt();
    await w.ruf('dialog:showAreaMissing', null);
    expect(w.kaesten[0].detail).toBe('');
  });
});

describe('Hinweis «Protokollierung ausgesetzt»', () => {
  for (const lage of LAGEN) {
    it.skipIf(lage.geht === false)(
      `Begleitdatei ${lage.name}: Der Hinweis nennt ${lage.grund}`,
      async () => {
        const w = welt({ historie: true });
        const { kopf } = legeUngeteilt(wurzel());
        const gelesen = (await w.ruf('file:read', kopf)).content;
        await lage.stelle(mddVon(kopf));
        const r = await w.ruf('file:save', kopf, `${gelesen}mehr\n`, { expected: gelesen });
        expect(r.ok).toBe(true);
        expect(w.defekte().map((m) => m.nutz)).toEqual([{ path: kopf, grund: lage.grund }]);
      },
    );
  }

  it('Ein anderer Melder ohne eigene Angabe meldet «beschädigt»', () => {
    const w = welt();
    w.historie.notifyMddDefect(w.fenster, 'C:\\Doku.md', 'kein JSON');
    expect(w.defekte()[0].nutz).toEqual({ path: 'C:\\Doku.md', grund: 'defekt' });
  });
});

describe('Einteilung des Grundes', () => {
  it.each([
    [{ grund: 'defekt' }, 'defekt'],
    [{ grund: 'busy' }, 'gesperrt'],
    [{ grund: 'collision' }, 'gesperrt'],
    [{ grund: 'fehler', code: 'EBUSY' }, 'gesperrt'],
    [{ grund: 'fehler', code: 'EPERM' }, 'gesperrt'],
    [{ grund: 'fehler', code: 'EACCES' }, 'gesperrt'],
    [{ grund: 'fehler', code: 'EROFS' }, 'gesperrt'],
    [{ grund: 'fehler', code: 'ENOSPC' }, 'sonstig'],
    [{ grund: 'ausgesetzt' }, 'sonstig'],
    [undefined, 'sonstig'],
  ])('%o ergibt «%s»', (ergebnis, grund) => {
    expect(sicherungsGrund(ergebnis)).toBe(grund);
  });
});

describe('Rückschreiben einer Aufgaben-Zeile', () => {
  it.each([false, true])(
    'Historie eingeschaltet: %s, Begleitdatei beschädigt: kein Teil geschrieben, die Antwort nennt den Grund als Satz',
    async (historie) => {
      const root = wurzel();
      const w = welt({ historie });
      const dok = legeGeteilt(root);
      fs.writeFileSync(dok.ziel, lies(dok.ziel).replace('ALTSTAND', '- [ ] Anrufen'));
      fs.writeFileSync(mddVon(dok.kopf), '{kaputt');
      const vorher = dok.dateien.map(lies);
      const { schreibeAufgabenZeile } = createAufgabenZeileSchreiben({
        resolveHistoryFor: async () => ({ effective: historie }),
        readPreviousTextFor: async (p) => lies(p),
        recordMddOnSave: w.historie.recordMddOnSave,
        tForWindow: (_w, k) => `${k}: {path}`,
      });
      const r = await schreibeAufgabenZeile(w.fenster, root, {
        filePath: dok.ziel,
        line: lies(dok.ziel).split('\n').indexOf('- [ ] Anrufen') + 1,
        expectedText: '- [ ] Anrufen',
        newText: '- [x] Anrufen',
        // Der letzte Teil wächst über die Schwelle, ein weiterer entsteht.
        insert: { text: `\n## Neu\n\n${FUELL}`, where: 'below' },
      });
      expect(r).toEqual({
        ok: false,
        reason: 'sicherung',
        message: `workflow.fehlschlag.backupFailed-defekt: ${path.basename(dok.kopf)}`,
      });
      expect(dok.dateien.map(lies)).toEqual(vorher);
      expect(fs.readdirSync(root)).toHaveLength(3);
    },
  );
});
