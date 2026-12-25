// 4T-003181 (Epic 3E-000492, Story 4S-000846): Weitere Wege, auf denen der Text
// eines geteilten Dokuments samt Zuordnungs-Zeile unter einem neuen Namen
// entsteht. Beide nehmen die Kopf-Datei roh von der Platte, nicht das
// zusammengesetzte Dokument: Neben der Zuordnung zum Original fehlt dem Ergebnis
// deshalb auch alles, was in den Folgeteilen steht.
//
// Die Kanäle (src/main/ipc/templates.js, attachments.js, files.js) laufen echt;
// nachgebaut sind Dialoge, Fenster und Einstellungen.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const { registerTemplatesIpc } = require('../../src/main/ipc/templates.js');
const { registerAttachmentsIpc } = require('../../src/main/ipc/attachments.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const { DOKUMENT_SCHWELLE } = require('../../src/shared/document-split.js');
const { readPartLine } = require('../../src/shared/document-parts.js');
const { analyzeTemplate, fillTemplate } = require('../../src/shared/template-engine.js');

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const tmpDirs = [];
afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function ordner() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-neu-'));
  tmpDirs.push(d);
  return d;
}

const lies = (p) => fs.readFileSync(p, 'utf8');
const zaehle = (text, stelle) => text.split(stelle).length - 1;

// Die Dateien des Originals «Gross»: Kopf-Datei und Folgeteile, Byte für Byte.
// Neue Datei und Anlage («Neu», «Gross-2») und deren eigene Folgeteile fallen
// nicht unter das Muster; jede Datei des Originals, auch eine hinzugekommene,
// bleibt im Vergleich.
const DATEI_DES_ORIGINALS = /^Gross(•part-\d+)?\.md$/;
function original(d) {
  const namen = fs.readdirSync(d).filter((n) => DATEI_DES_ORIGINALS.test(n));
  return Object.fromEntries(namen.sort().map((n) => [n, fs.readFileSync(path.join(d, n))]));
}

// Welche Dateien weichen ab? Namen statt ganzer Inhalte, sonst stünden Megabytes
// in der Fehlermeldung.
function abweichend(vorher, nachher) {
  const namen = new Set([...Object.keys(vorher), ...Object.keys(nachher)]);
  return [...namen]
    .filter((n) => !vorher[n] || !nachher[n] || !vorher[n].equals(nachher[n]))
    .sort();
}

function kanaele(d, { grenze = 5 * 1024 * 1024 } = {}) {
  const handlers = new Map();
  const handle = (k, fn) => handlers.set(k, fn);
  const fenster = {
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_w, k) => k,
    getStore: () => null,
    isMarkdownPath: (p) => /\.md$/i.test(p),
  };
  registerFilesIpc(handle, {
    ...fenster,
    isMddPath: (p) => /\.mdd[ab]?$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: async () => ({ ok: true }),
    saveGuard,
    pushRecent: () => {},
    readAreaLinks: async () => [],
  });
  registerTemplatesIpc(handle, {
    ...fenster,
    MAX_EMBED_BYTES: grenze,
    resolveTemplatesForWindow: async () => ({ sources: [{ key: 'eigene', name: '', folder: d }] }),
  });
  registerAttachmentsIpc(handle, {
    ...fenster,
    // Einstellung «Anlagen neben dem Dokument».
    resolveAttachmentsConfig: async () => ({ form: 'neben' }),
    bereinigterQuellName: (name) => name,
    checkTarget: async () => null,
  });
  const ev = { sender: { id: 1 } };
  return (kanal, ...args) => handlers.get(kanal)(ev, ...args);
}

// «Gross.md» mit Platz für mindestens drei Dateien, geteilt über `file:save`.
// `satz` füllt die Absätze; mit Umlauten liegt die Länge in Bytes über der in
// Zeichen.
async function geteiltesDokument(
  d,
  ruf,
  satz = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. ',
) {
  const kopf = path.join(d, 'Gross.md');
  const absatz = `${satz.repeat(400)}\n\n`;
  let text = '# Gross\n\n';
  for (let i = 1; text.length < DOKUMENT_SCHWELLE * 2.5; i += 1) {
    text += `## Abschnitt ${i}.\n\n${absatz}`;
  }
  text += 'Ende Gross\n';
  fs.writeFileSync(kopf, text, 'utf8');
  expect(await ruf('file:save', kopf, text)).toMatchObject({ ok: true, geteilt: true });
  expect(readPartLine(lies(kopf))).toMatchObject({ base: 'Gross', index: 1 });
  expect(Object.keys(original(d)).length).toBeGreaterThanOrEqual(3);
  return kopf;
}

// Öffnet die Datei, ergänzt am Ende eine Zeile und speichert gegen den
// gelesenen Stand, wie der Anwender im Reiter.
async function aendereUndSpeichere(ruf, pfad, zeile) {
  const stand = await ruf('file:read', pfad);
  expect(stand).toMatchObject({ ok: true });
  const r = await ruf('file:save', stand.path, `${stand.content}${zeile}\n`, {
    expected: stand.content,
  });
  expect(r).toMatchObject({ ok: true });
}

describe('neue Datei aus einem geteilten Dokument (4T-003181)', () => {
  it('«Neue Datei aus Vorlage» mit geteilter Vorlage: vollständig und ohne Zuordnung zur Vorlage', async () => {
    const d = ordner();
    const ruf = kanaele(d);
    await geteiltesDokument(d, ruf);

    const vorlage = await ruf('templates:read', { relPath: 'Gross.md' });
    expect(vorlage.ok).toBe(true);
    const gefuellt = fillTemplate(analyzeTemplate(vorlage.content), {
      title: 'Neu',
      nowMs: 0,
      answers: {},
    });
    const neu = await ruf('templates:createFile', {
      dirPath: d,
      name: 'Neu.md',
      content: gefuellt.text,
    });
    expect(neu).toMatchObject({ ok: true });

    const geladen = await ruf('file:read', neu.path);
    expect.soft(readPartLine(lies(neu.path))).toBe(null);
    expect.soft(path.basename(geladen.path)).toBe('Neu.md');
    expect.soft(gefuellt.text.includes('Ende Gross')).toBe(true);
  });

  it('neue Datei aus geteilter Vorlage danach ändern: die Vorlage und alle ihre Teile bleiben byte-gleich', async () => {
    const d = ordner();
    const ruf = kanaele(d);
    await geteiltesDokument(d, ruf);
    const vorher = original(d);

    const vorlage = await ruf('templates:read', { relPath: 'Gross.md' });
    expect(vorlage.ok).toBe(true);
    const neu = await ruf('templates:createFile', {
      dirPath: d,
      name: 'Neu.md',
      content: vorlage.content,
    });
    expect(neu).toMatchObject({ ok: true });
    await aendereUndSpeichere(ruf, neu.path, 'Nur in der neuen Datei');

    expect(abweichend(vorher, original(d))).toEqual([]);
    const geladen = await ruf('file:read', neu.path);
    expect(path.basename(geladen.path)).toBe('Neu.md');
    expect(zaehle(geladen.content, 'Nur in der neuen Datei')).toBe(1);
  });

  it('Kopf-Datei als Anlage neben dem Dokument: die Anlage öffnet nicht das Original', async () => {
    const d = ordner();
    const ruf = kanaele(d);
    const kopf = await geteiltesDokument(d, ruf);
    const notiz = path.join(d, 'Notiz.md');
    fs.writeFileSync(notiz, '# Notiz\n', 'utf8');

    const anlage = await ruf('attachment:store', {
      dokumentPfad: notiz,
      quellPfad: kopf,
      name: 'Gross.md',
    });
    expect(anlage).toMatchObject({ ok: true, name: 'Gross-2.md' });

    const geladen = await ruf('file:read', anlage.pfad);
    expect.soft(readPartLine(lies(anlage.pfad))).toBe(null);
    expect.soft(path.basename(geladen.path)).toBe('Gross-2.md');
    // AK12, ganzer Text: Das Ende des letzten Teils steht genau einmal darin.
    expect.soft(zaehle(geladen.content, 'Ende Gross')).toBe(1);
  });

  it('Anlage danach ändern: das Original und alle seine Teile bleiben byte-gleich', async () => {
    const d = ordner();
    const ruf = kanaele(d);
    const kopf = await geteiltesDokument(d, ruf);
    const notiz = path.join(d, 'Notiz.md');
    fs.writeFileSync(notiz, '# Notiz\n', 'utf8');
    const vorher = original(d);

    const anlage = await ruf('attachment:store', {
      dokumentPfad: notiz,
      quellPfad: kopf,
      name: 'Gross.md',
    });
    expect(anlage).toMatchObject({ ok: true, name: 'Gross-2.md' });
    await aendereUndSpeichere(ruf, anlage.pfad, 'Nur in der Anlage');

    expect(abweichend(vorher, original(d))).toEqual([]);
    const geladen = await ruf('file:read', anlage.pfad);
    expect(path.basename(geladen.path)).toBe('Gross-2.md');
    expect(zaehle(geladen.content, 'Nur in der Anlage')).toBe(1);
  });

  // Zweitblick, Runde 1, Befund H6: Die Grenze des Kanals gilt in Bytes, auch
  // für eine geteilte Vorlage; Umlaute zählen dort doppelt.
  it('geteilte Vorlage mit Umlauten: die Grenze gilt in Bytes, nicht in Zeichen', async () => {
    const d = ordner();
    await geteiltesDokument(d, kanaele(d), 'Größere Übungen für äußerst schöne Öfen. ');
    const ganz = await kanaele(d)('templates:read', { relPath: 'Gross.md' });
    expect(ganz.ok).toBe(true);
    const bytes = Buffer.byteLength(ganz.content, 'utf8');
    // Die Prüfung trägt nur, wenn die Zeichen-Zahl unter der Grenze liegt.
    expect(ganz.content.length).toBeLessThan(bytes - 1);

    const genau = await kanaele(d, { grenze: bytes })('templates:read', { relPath: 'Gross.md' });
    const knapp = await kanaele(d, { grenze: bytes - 1 })('templates:read', {
      relPath: 'Gross.md',
    });

    expect(genau).toMatchObject({ ok: true });
    expect(knapp).toEqual({ ok: false, error: 'too-large' });
  });
});

// AK11 nennt fünf Wege aus einer Vorlage. Der Prüffall oben fährt den Kanal
// `templates:read` echt; dass jeder Weg über ihn liest und keiner die
// Vorlagen-Datei an ihm vorbei holt, hält dieser Wächter am Quelltext fest.
describe('jeder Weg aus einer Vorlage liest über `templates:read` (4T-003181, AK11)', () => {
  const quelle = (rel) => fs.readFileSync(path.join(WURZEL, rel), 'utf8');

  // Rumpf einer Funktion auf oberster Ebene: von ihrer Kopfzeile bis zur
  // schließenden Klammer am Zeilenanfang.
  function rumpf(text, name) {
    const kopf = new RegExp(`^(?:export )?(?:async )?function ${name}\\(`, 'm').exec(text);
    expect(kopf, `Funktion ${name} fehlt`).not.toBe(null);
    const rest = text.slice(kopf.index);
    const ende = rest.indexOf('\n}\n');
    expect(ende).toBeGreaterThan(0);
    return rest.slice(0, ende + 2);
  }

  // Ein direkter Datei-Lese-Weg im Anzeige-Prozess.
  const DIREKT_LESEN = /api\.(?:readFile|readDocument|readText)\b|['"]file:read['"]/;

  it('die Brücke führt `templatesRead` auf den Kanal `templates:read`', () => {
    expect(quelle('src/main/preload.js')).toMatch(
      /templatesRead: \(p, k\) => ipcRenderer\.invoke\('templates:read',/,
    );
  });

  it.each([
    [
      'Menü «Neue Datei aus Vorlage», Ordner-Regel, Vorlage einfügen',
      'src/renderer/modules/templates.js',
      'resolveFilledTemplate',
    ],
    ['Journal-Eintrag', 'src/renderer/modules/calendar/journals.js', 'buildEntryContent'],
    [
      'Workflow «from-template»',
      'src/renderer/modules/workflows/workflow-start.js',
      'leseVorlagen',
    ],
  ])('%s: liest über api.templatesRead und nie direkt', (_weg, datei, funktion) => {
    const r = rumpf(quelle(datei), funktion);
    expect(r).toMatch(/api\.templatesRead\(/);
    expect(r).not.toMatch(DIREKT_LESEN);
  });

  it('Menü und Ordner-Regel füllen über resolveFilledTemplate', () => {
    const text = quelle('src/renderer/modules/templates.js');
    expect(rumpf(text, 'newFileFromTemplate')).toMatch(/resolveFilledTemplate\(/);
    expect(rumpf(text, 'applyFolderRuleToCreatedFile')).toMatch(/resolveFilledTemplate\(/);
    // Das Modul der Vorlagen liest an keiner Stelle eine Datei direkt.
    expect(text).not.toMatch(DIREKT_LESEN);
  });

  it('Notiz aus Karte füllt über resolveFilledTemplate', () => {
    const r = rumpf(
      quelle('src/renderer/modules/kanban/kanban-notiz-erzeugen.js'),
      'standardWerkzeuge',
    );
    expect(r).toMatch(/fuelle: [\s\S]*?m\.resolveFilledTemplate\(/);
    expect(r).not.toMatch(DIREKT_LESEN);
  });

  it('der Journal-Eintrag liest im ganzen Modul keine Datei direkt', () => {
    expect(quelle('src/renderer/modules/calendar/journals.js')).not.toMatch(DIREKT_LESEN);
  });
});
