// 4T-003050 (Epic 3E-000463, Story 4S-000003, AK3 und AK4): Eine Datei, deren
// Zeilen allein mit einem Wagenrücklauf-Zeichen (`\r`) enden, gilt nach dem
// Öffnen nicht als geändert.
//
// **Befund.** `file:read` glich nur das Paar `\r\n` an. Der Editor
// (CodeMirror) trennt Zeilen dagegen auch am einzelnen `\r` und liefert den
// Inhalt mit `\n`; der Vergleich mit dem gelesenen Stand schlug deshalb sofort
// an, und das Schließen fragte nach dem Speichern (Abnahmen 3E-000447/001 und
// /002 an 1.161.3 und 1.162.0).
//
// **Verhalten nach der Behebung.** Lesen, Speichern, Speichern unter, das
// Lesen der Teile eines geteilten Dokuments und der Vergleich des
// Speicher-Wächters gleichen `\r\n` und das einzelne `\r` an (`/\r\n?/g`).
// Dateien mit `\n` und mit `\r\n` verhalten sich unverändert.
//
// Alles über `require`, damit die Prüfung dieselben Modul-Instanzen trifft wie
// der Kanal (Vorbild test/unit/teilung-fremde-datei.test.js).
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EditorState } = require('@codemirror/state');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const selbstSchreib = require('../../src/main/documents/self-write.js');

const tmpDirs = [];
afterEach(() => {
  selbstSchreib._laufLeeren();
  selbstSchreib._leeren();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function ordner() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wagenruecklauf-'));
  tmpDirs.push(d);
  return d;
}

// Der echte Kanal mit `file:read` und `file:save`; ohne Bereich ist das Lesen
// nicht begrenzt.
function kanal() {
  const handlers = new Map();
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_w, k) => k,
    isMddPath: (p) => /\.mdd[ab]?$/i.test(p),
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => ({ ok: true }),
    saveGuard,
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
  });
  const ev = { sender: { id: 1 } };
  return {
    lies: (p) => handlers.get('file:read')(ev, p),
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
  };
}

// Was der Editor aus dem gelesenen Inhalt macht; das Änderungs-Kennzeichen
// vergleicht diesen Stand mit dem gelesenen.
const imEditor = (text) => EditorState.create({ doc: text }).doc.toString();

async function oeffne(platte) {
  const datei = path.join(ordner(), 'Notiz.md');
  fs.writeFileSync(datei, platte, 'utf8');
  const k = kanal();
  const gelesen = await k.lies(datei);
  return { datei, k, gelesen };
}

describe('Datei mit einzelnem Wagenrücklauf (4T-003050)', () => {
  it('AK1: nach dem Öffnen gleicht der Editor-Stand dem gelesenen Stand', async () => {
    const { gelesen } = await oeffne('# Titel\r\rErste Zeile\rZweite Zeile\r');
    expect(gelesen.ok).toBe(true);
    expect(gelesen.content).toBe('# Titel\n\nErste Zeile\nZweite Zeile\n');
    expect(imEditor(gelesen.content)).toBe(gelesen.content);
  });

  it('AK1: Speichern des unveränderten Stands meldet keinen Konflikt und schreibt einheitlich', async () => {
    const { datei, k, gelesen } = await oeffne('Eins\rZwei\r');
    const ergebnis = await k.speichere(datei, imEditor(gelesen.content), {
      expected: gelesen.content,
    });
    expect(ergebnis.ok).toBe(true);
    expect(fs.readFileSync(datei, 'utf8')).toBe('Eins\nZwei\n');
  });

  it('AK1: gemischte Zeilenenden werden alle angeglichen', async () => {
    const { gelesen } = await oeffne('a\r\nb\rc\nd');
    expect(gelesen.content).toBe('a\nb\nc\nd');
    expect(imEditor(gelesen.content)).toBe(gelesen.content);
  });

  it('Speicher-Wächter: einzelnes \\r gegen \\n ist kein Konflikt, anderer Text schon', () => {
    expect(saveGuard.istKonflikt('Eins\rZwei\r', 'Eins\nZwei\n')).toBe(false);
    expect(saveGuard.istKonflikt('Eins\rDrei\r', 'Eins\nZwei\n')).toBe(true);
  });

  it('AK2: Dateien mit Zeilenvorschub und mit Paar verhalten sich unverändert', async () => {
    const lf = await oeffne('Eins\nZwei\n');
    expect(lf.gelesen.content).toBe('Eins\nZwei\n');
    const crlf = await oeffne('Eins\r\nZwei\r\n');
    expect(crlf.gelesen.content).toBe('Eins\nZwei\n');
    expect(imEditor(crlf.gelesen.content)).toBe(crlf.gelesen.content);
    const ergebnis = await crlf.k.speichere(crlf.datei, crlf.gelesen.content, {
      expected: crlf.gelesen.content,
    });
    expect(ergebnis.ok).toBe(true);
  });
});
