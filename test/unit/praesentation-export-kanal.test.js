// 4T-002163 (Epic 3E-000149): Die Kanaele des Hauptprozesses fuer die beiden
// Ausgaben des Foliensatzes — `presentationPdf:print`,
// `presentationHtml:chooseFolder` und `presentationHtml:write`.
//
// Gemessen am echten Handler aus `src/main/ipc/presentation-export.js` (Muster
// praesentation-vollbild-kanal.test.js): Fenster und Dialog sind Attrappen,
// geschrieben wird in ein Wegwerf-Verzeichnis ueber den echten Schreibweg.
// Die Registrierung in main.js ist im Unit-Kontext nicht ladbar (Electron) und
// wird gegen den QUELLTEXT geprueft.
import { afterAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  registerPresentationExportIpc,
  zielOrdner,
  sichererOrdnerName,
  entferneUeberzaehlige,
  seitenName,
} = require('../../src/main/ipc/presentation-export.js');
const { folienPdfOptionen } = require('../../src/shared/pdf-options.js');

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wurzeln = [];
function wegwerf() {
  const w = fs.mkdtempSync(path.join(os.tmpdir(), 'folien-export-'));
  wurzeln.push(w);
  return w;
}
afterAll(() => {
  for (const w of wurzeln) fs.rmSync(w, { recursive: true, force: true });
});

function fenster() {
  const w = {
    hintergrund: '#1e1e1e',
    isDestroyed: () => false,
    getBackgroundColor: () => w.hintergrund,
    setBackgroundColor: vi.fn((farbe) => {
      w.hintergrund = farbe;
    }),
    webContents: {
      printToPDF: vi.fn(async () => {
        w.druckHintergrund = w.hintergrund;
        return Buffer.from('%PDF-1.7 Folien');
      }),
    },
  };
  return w;
}

// `rueckfrage` ist der Knopf der Rückfrage vor dem Ersetzen: 0 «Ersetzen»,
// 1 «Abbrechen» (Vorgabe, wie Escape).
function kanaele({
  absender = fenster(),
  dialogAntwort = { canceled: true },
  rueckfrage = 1,
} = {}) {
  const handler = new Map();
  const logger = { warn: vi.fn(), error: vi.fn() };
  const dialog = {
    showOpenDialog: vi.fn(async () => dialogAntwort),
    showMessageBox: vi.fn(async () => ({ response: rueckfrage })),
  };
  registerPresentationExportIpc((name, fn) => handler.set(name, fn), {
    app: { getPath: () => 'C:\\Home' },
    dialog,
    senderWindow: () => absender,
    tForWindow: (_w, key) => `T:${key}`,
    logger,
  });
  return { handler, dialog, absender, logger };
}

/** Wählt `ordner` über den Ordner-Dialog des Kanals, wie es der Anwender tut. */
async function waehleOrdner(k, ordner, unterordner = 'Vortrag-Folien') {
  k.dialog.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [ordner] });
  return k.handler.get('presentationHtml:chooseFolder')({}, { suggestedDir: null, unterordner });
}

const schreibe = (k, ordner, seiten, unterordner = 'Vortrag-Folien') =>
  k.handler.get('presentationHtml:write')({}, ordner, unterordner, seiten);

const seite = (nr) => `folie-${String(nr).padStart(3, '0')}.html`;

/** Legt einen früheren HTML-Export mit `anzahl` Folien an. */
function fruehererExport(ordner, anzahl = 4) {
  fs.mkdirSync(ordner, { recursive: true });
  fs.writeFileSync(path.join(ordner, 'index.html'), 'alt');
  for (let nr = 1; nr <= anzahl; nr += 1) fs.writeFileSync(path.join(ordner, seite(nr)), 'alt');
}

/** Name und Inhalt jeder Datei unmittelbar im Ordner, für den Vergleich Byte für Byte. */
function inhalt(ordner) {
  const out = {};
  for (const e of fs.readdirSync(ordner, { withFileTypes: true })) {
    out[e.name] = e.isFile() ? fs.readFileSync(path.join(ordner, e.name), 'utf8') : 'DIR';
  }
  return out;
}

const ZWEI_SEITEN = [
  { name: 'index.html', text: '<p>1</p>' },
  { name: 'folie-001.html', text: '<p>1</p>' },
  { name: 'folie-002.html', text: '<p>2</p>' },
];
const ABGEWIESEN = { ok: false, error: 'T:presentation.export.pptxGrund.schreiben' };

describe('presentationPdf:print', () => {
  it('druckt im Folien-Format ohne Rand und schreibt die Datei', async () => {
    const { handler, absender } = kanaele();
    const ziel = path.join(wegwerf(), 'Vortrag.pdf');
    const antwort = await handler.get('presentationPdf:print')({}, ziel, '4:3');
    expect(antwort).toEqual({ ok: true, path: path.resolve(ziel) });
    expect(absender.webContents.printToPDF).toHaveBeenCalledWith(folienPdfOptionen('4:3'));
    expect(fs.readFileSync(ziel, 'utf8')).toBe('%PDF-1.7 Folien');
    // Weisser Grund fuer die Druck-Dauer, danach der alte.
    expect(absender.druckHintergrund).toBe('#ffffff');
    expect(absender.hintergrund).toBe('#1e1e1e');
  });

  it('ohne Pfad: Fehler statt Druck', async () => {
    const { handler, absender } = kanaele();
    const antwort = await handler.get('presentationPdf:print')({}, '', '16:9');
    expect(antwort.ok).toBe(false);
    expect(absender.webContents.printToPDF).not.toHaveBeenCalled();
  });

  it('ein Format, das kein Text ist, faellt auf 16:9', async () => {
    const { handler, absender } = kanaele();
    await handler.get('presentationPdf:print')({}, path.join(wegwerf(), 'a.pdf'), 42);
    expect(absender.webContents.printToPDF).toHaveBeenCalledWith(folienPdfOptionen('16:9'));
  });
});

describe('presentationHtml:chooseFolder', () => {
  it('Abbruch: nichts gewaehlt', async () => {
    const { handler } = kanaele();
    expect(await handler.get('presentationHtml:chooseFolder')({}, {})).toEqual({
      ok: false,
      canceled: true,
    });
  });

  it('Ordner-Dialog mit Anlegen, Vorgabe der Ordner des Dokuments', async () => {
    const { handler, dialog } = kanaele({
      dialogAntwort: { canceled: false, filePaths: ['C:\\Ziel'] },
    });
    const antwort = await handler.get('presentationHtml:chooseFolder')(
      {},
      { suggestedDir: 'C:\\Dokumente' },
    );
    expect(antwort).toEqual({ ok: true, path: path.resolve('C:\\Ziel') });
    const [, optionen] = dialog.showOpenDialog.mock.calls[0];
    expect(optionen.properties).toEqual(['openDirectory', 'createDirectory']);
    expect(optionen.defaultPath).toBe('C:\\Dokumente');
    expect(optionen.title).toBe('T:presentation.export.ordnerDialogTitel');
  });

  it('pfadloses Dokument: Vorgabe Home-Verzeichnis', async () => {
    const { handler, dialog } = kanaele();
    await handler.get('presentationHtml:chooseFolder')({}, { suggestedDir: null });
    expect(dialog.showOpenDialog.mock.calls[0][1].defaultPath).toBe('C:\\Home');
  });
});

describe('presentationHtml:write', () => {
  const SEITEN = [
    { name: 'index.html', text: '<p>1</p>' },
    { name: 'folie-001.html', text: '<p>1</p>' },
    { name: 'folie-002.html', text: '<p>2</p>' },
  ];

  it('leerer Ordner: die Seiten entstehen darin', async () => {
    const { handler } = kanaele();
    const ordner = wegwerf();
    const antwort = await handler.get('presentationHtml:write')({}, ordner, 'X-Folien', SEITEN);
    expect(antwort.ok).toBe(true);
    expect(antwort.path).toBe(ordner);
    expect(fs.readdirSync(ordner).sort()).toEqual([
      'folie-001.html',
      'folie-002.html',
      'index.html',
    ]);
    expect(fs.readFileSync(path.join(ordner, 'folie-002.html'), 'utf8')).toBe('<p>2</p>');
  });

  it('Ordner mit fremdem Inhalt: Unterordner <Name>-Folien, der fremde Inhalt bleibt', async () => {
    const { handler } = kanaele();
    const ordner = wegwerf();
    fs.writeFileSync(path.join(ordner, 'Vortrag.md'), '# fremd');
    const antwort = await handler.get('presentationHtml:write')(
      {},
      ordner,
      'Vortrag-Folien',
      SEITEN,
    );
    expect(antwort.ok).toBe(true);
    expect(antwort.name).toBe('Vortrag-Folien');
    expect(fs.readdirSync(ordner).sort()).toEqual(['Vortrag-Folien', 'Vortrag.md']);
    expect(fs.readdirSync(path.join(ordner, 'Vortrag-Folien'))).toHaveLength(3);
  });

  // 4T-003134 (F4): bis dahin «wird ersetzt statt verschachtelt», ohne
  // Rückfrage und ohne Entfernen der überzähligen Seiten.
  it('Ordner mit einem früheren Export: nach «Ersetzen» ersetzt, überzählige Seiten entfernt', async () => {
    const k = kanaele({ rueckfrage: 0 });
    const ordner = wegwerf();
    fruehererExport(ordner);
    fs.writeFileSync(path.join(ordner, 'Thumbs.db'), 'x');
    expect(await waehleOrdner(k, ordner)).toEqual({ ok: true, path: ordner });
    const antwort = await schreibe(k, ordner, SEITEN, 'X-Folien');
    expect(antwort).toEqual({ ok: true, path: ordner, name: path.basename(ordner) });
    expect(fs.readdirSync(ordner).sort()).toEqual([
      'Thumbs.db',
      'folie-001.html',
      'folie-002.html',
      'index.html',
    ]);
    expect(fs.readFileSync(path.join(ordner, 'index.html'), 'utf8')).toBe('<p>1</p>');
    expect(fs.readFileSync(path.join(ordner, 'folie-002.html'), 'utf8')).toBe('<p>2</p>');
  });

  it('nur Seiten-Namen des Exports; nichts wird geschrieben, wenn einer abweicht', async () => {
    const { handler } = kanaele();
    const ordner = wegwerf();
    for (const name of ['../boese.html', 'notizen.txt', 'folie-1.html', 'index.htm']) {
      const antwort = await handler.get('presentationHtml:write')({}, ordner, 'X', [
        { name: 'index.html', text: 'a' },
        { name, text: 'b' },
      ]);
      expect(antwort.ok, name).toBe(false);
    }
    expect(fs.readdirSync(ordner)).toEqual([]);
  });

  it('ohne Ordner oder ohne Seiten: Fehler', async () => {
    const { handler } = kanaele();
    expect((await handler.get('presentationHtml:write')({}, '', 'X', SEITEN)).ok).toBe(false);
    expect((await handler.get('presentationHtml:write')({}, wegwerf(), 'X', [])).ok).toBe(false);
  });
});

// 4T-003134: Rückfrage vor dem Ersetzen eines früheren HTML-Exports
// (Story 4S-001057, AK11). Die Nummern F1 bis F10 sind die des Plans der Aufgabe.
describe('Rückfrage vor dem Ersetzen eines früheren HTML-Exports (4T-003134)', () => {
  it('F1 Ordner-Wahl bei früherem Export: Rückfrage, «Abbrechen» ist Vorgabe, Detail nennt das Entfernen', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    const k = kanaele({ rueckfrage: 0 });
    expect(await waehleOrdner(k, ordner)).toEqual({ ok: true, path: ordner });
    expect(k.dialog.showMessageBox).toHaveBeenCalledTimes(1);
    const [besitzer, optionen] = k.dialog.showMessageBox.mock.calls[0];
    expect(besitzer).toBe(k.absender);
    expect(optionen).toEqual({
      type: 'question',
      title: 'T:presentation.export.ersetzenTitel',
      message: 'T:presentation.export.ersetzenHtmlMeldung',
      detail: 'T:presentation.export.ersetzenHtmlDetail',
      buttons: ['T:presentation.export.ersetzenKnopf', 'T:presentation.export.ersetzenAbbrechen'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
  });

  it('F1 die Texte der Rückfrage nennen den Ordner und das Entfernen', () => {
    const de = JSON.parse(fs.readFileSync(path.join(WURZEL, 'src/i18n/de.json'), 'utf8'));
    expect(de['presentation.export.ersetzenHtmlMeldung']).toContain('{ordner}');
    expect(de['presentation.export.ersetzenHtmlDetail']).toContain('entfernt');
    expect(de['presentation.export.ersetzenKnopf']).toBe('Ersetzen');
    expect(de['presentation.export.ersetzenAbbrechen']).toBe('Abbrechen');
  });

  it('F2 leerer, neuer und fremder Ordner: keine Rückfrage', async () => {
    const leer = wegwerf();
    const neu = path.join(wegwerf(), 'Seiten');
    const fremd = wegwerf();
    fs.writeFileSync(path.join(fremd, 'Vortrag.md'), '# fremd');
    // Nur die Startseite ist kein früherer Export.
    const halb = wegwerf();
    fs.writeFileSync(path.join(halb, 'index.html'), 'eigene Seite');
    const k = kanaele();
    for (const ordner of [leer, neu, fremd, halb]) {
      expect(await waehleOrdner(k, ordner)).toEqual({ ok: true, path: ordner });
    }
    expect(k.dialog.showMessageBox).not.toHaveBeenCalled();
    expect((await schreibe(k, halb, ZWEI_SEITEN)).path).toBe(path.join(halb, 'Vortrag-Folien'));
    expect(fs.readFileSync(path.join(halb, 'index.html'), 'utf8')).toBe('eigene Seite');
  });

  it('F3 «Abbrechen»: Abbruch-Antwort, Ordner unverändert, kein Unterordner', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    fs.writeFileSync(path.join(ordner, 'Vortrag.md'), '# fremd');
    const vorher = inhalt(ordner);
    const k = kanaele({ rueckfrage: 1 });
    expect(await waehleOrdner(k, ordner)).toEqual({ ok: false, canceled: true });
    expect(k.dialog.showMessageBox).toHaveBeenCalledTimes(1);
    expect(inhalt(ordner)).toEqual(vorher);
  });

  it('F5 fremde und ähnlich benannte Dateien bleiben liegen', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    const eigene = ['Vortrag.md', 'folie-alt.html', 'folie-003.html.bak', 'folie-0005.html'];
    for (const name of eigene) fs.writeFileSync(path.join(ordner, name), `eigen ${name}`);
    fs.mkdirSync(path.join(ordner, 'folie-009.html'));
    const k = kanaele({ rueckfrage: 0 });
    await waehleOrdner(k, ordner);
    expect((await schreibe(k, ordner, ZWEI_SEITEN)).ok).toBe(true);
    expect(fs.readdirSync(ordner).sort()).toEqual(
      [...eigene, 'folie-001.html', 'folie-002.html', 'folie-009.html', 'index.html'].sort(),
    );
    for (const name of eigene) {
      expect(fs.readFileSync(path.join(ordner, name), 'utf8')).toBe(`eigen ${name}`);
    }
    expect(fs.statSync(path.join(ordner, 'folie-009.html')).isDirectory()).toBe(true);
  });

  it('F6 Verknüpfung und Nicht-Datei mit Folien-Namen bleiben liegen (Ersatz-Dateisystem)', async () => {
    const eintrag = (name, art) => ({
      name,
      isFile: () => art === 'datei',
      isSymbolicLink: () => art === 'verknuepfung',
      isDirectory: () => art === 'ordner',
    });
    const entfernt = [];
    const dateisystem = {
      readdir: async (_ordner, optionen) => {
        expect(optionen).toEqual({ withFileTypes: true });
        return [
          eintrag('index.html', 'datei'),
          eintrag('folie-002.html', 'datei'),
          eintrag('folie-003.html', 'datei'),
          eintrag('folie-004.html', 'verknuepfung'),
          eintrag('folie-005.html', 'ordner'),
          // Zwischen Liste und Entfernen zur Verknüpfung geworden.
          eintrag('folie-006.html', 'datei'),
          eintrag('folie-0007.html', 'datei'),
          eintrag('folie-008.htm', 'datei'),
        ];
      },
      lstat: async (pfad) => ({ isFile: () => !pfad.endsWith('folie-006.html') }),
      unlink: async (pfad) => {
        entfernt.push(path.basename(pfad));
      },
    };
    expect(await entferneUeberzaehlige('C:\\Z', 2, seitenName, dateisystem)).toBe(1);
    expect(entfernt).toEqual(['folie-003.html']);
  });

  it('F7 Schreiben in einen früheren Export ohne Bestätigung: abgewiesen, nichts geschrieben', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    const vorher = inhalt(ordner);
    const k = kanaele();
    expect(await schreibe(k, ordner, ZWEI_SEITEN)).toEqual(ABGEWIESEN);
    expect(inhalt(ordner)).toEqual(vorher);
    expect(k.logger.warn).toHaveBeenCalledTimes(1);
  });

  it('F7 die Bestätigung eines anderen Ordners trägt nicht', async () => {
    const bestaetigt = wegwerf();
    const anderer = wegwerf();
    fruehererExport(bestaetigt);
    fruehererExport(anderer);
    const vorher = inhalt(anderer);
    const k = kanaele({ rueckfrage: 0 });
    await waehleOrdner(k, bestaetigt);
    expect(await schreibe(k, anderer, ZWEI_SEITEN)).toEqual(ABGEWIESEN);
    expect(inhalt(anderer)).toEqual(vorher);
    expect(await schreibe(k, bestaetigt, ZWEI_SEITEN)).toEqual(ABGEWIESEN);
  });

  it('F7 die Bestätigung eines anderen Fensters trägt nicht', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    const vorher = inhalt(ordner);
    let absender = fenster();
    const handler = new Map();
    const dialog = {
      showOpenDialog: vi.fn(async () => ({ canceled: false, filePaths: [ordner] })),
      showMessageBox: vi.fn(async () => ({ response: 0 })),
    };
    registerPresentationExportIpc((name, fn) => handler.set(name, fn), {
      app: { getPath: () => 'C:\\Home' },
      dialog,
      senderWindow: () => absender,
      tForWindow: (_w, key) => `T:${key}`,
      logger: { warn: vi.fn(), error: vi.fn() },
    });
    await handler.get('presentationHtml:chooseFolder')({}, {});
    absender = fenster();
    expect(await handler.get('presentationHtml:write')({}, ordner, 'X', ZWEI_SEITEN)).toEqual(
      ABGEWIESEN,
    );
    expect(inhalt(ordner)).toEqual(vorher);
  });

  it('F8 Fehlschlag beim Schreiben: nichts entfernt, Fehlschlag gemeldet', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    // Die zweite Seite lässt sich nicht ersetzen: An ihrem Platz liegt ein
    // nicht leerer Ordner.
    fs.rmSync(path.join(ordner, 'folie-002.html'));
    fs.mkdirSync(path.join(ordner, 'folie-002.html'));
    fs.writeFileSync(path.join(ordner, 'folie-002.html', 'x.txt'), 'x');
    const k = kanaele({ rueckfrage: 0 });
    await waehleOrdner(k, ordner);
    const antwort = await schreibe(k, ordner, ZWEI_SEITEN);
    expect(antwort.ok).toBe(false);
    expect(antwort.error).toBeTruthy();
    expect(fs.readFileSync(path.join(ordner, 'folie-003.html'), 'utf8')).toBe('alt');
    expect(fs.readFileSync(path.join(ordner, 'folie-004.html'), 'utf8')).toBe('alt');
  });

  it('F9 früherer Export im Unterordner: Rückfrage, danach ersetzt', async () => {
    const ordner = wegwerf();
    const unter = path.join(ordner, 'Vortrag-Folien');
    fs.writeFileSync(path.join(ordner, 'Vortrag.md'), '# fremd');
    fruehererExport(unter);
    const k = kanaele({ rueckfrage: 0 });
    expect(await waehleOrdner(k, ordner)).toEqual({ ok: true, path: ordner });
    expect(k.dialog.showMessageBox).toHaveBeenCalledTimes(1);
    expect(await schreibe(k, ordner, ZWEI_SEITEN)).toEqual({
      ok: true,
      path: unter,
      name: 'Vortrag-Folien',
    });
    expect(fs.readdirSync(unter).sort()).toEqual([
      'folie-001.html',
      'folie-002.html',
      'index.html',
    ]);
    expect(fs.readdirSync(ordner).sort()).toEqual(['Vortrag-Folien', 'Vortrag.md']);
  });

  it('F9 die Rückfrage nennt den vollständigen Pfad des Ziels, hier den Unterordner', async () => {
    const ordner = wegwerf();
    const unter = path.join(ordner, 'Vortrag-Folien');
    fs.writeFileSync(path.join(ordner, 'Vortrag.md'), '# fremd');
    fruehererExport(unter);
    const handler = new Map();
    const dialog = {
      showOpenDialog: vi.fn(async () => ({ canceled: false, filePaths: [ordner] })),
      showMessageBox: vi.fn(async () => ({ response: 1 })),
    };
    registerPresentationExportIpc((name, fn) => handler.set(name, fn), {
      app: { getPath: () => 'C:\\Home' },
      dialog,
      senderWindow: () => fenster(),
      tForWindow: (_w, key) => (key.endsWith('HtmlMeldung') ? 'In {ordner} liegt' : key),
    });
    const vorher = inhalt(unter);
    expect(
      await handler.get('presentationHtml:chooseFolder')({}, { unterordner: 'Vortrag-Folien' }),
    ).toEqual({ ok: false, canceled: true });
    expect(dialog.showMessageBox.mock.calls[0][1].message).toBe(`In ${unter} liegt`);
    expect(inhalt(unter)).toEqual(vorher);
  });

  it('F10 die Bestätigung gilt einmal', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    const k = kanaele({ rueckfrage: 0 });
    await waehleOrdner(k, ordner);
    expect((await schreibe(k, ordner, ZWEI_SEITEN)).ok).toBe(true);
    const danach = inhalt(ordner);
    expect(await schreibe(k, ordner, ZWEI_SEITEN.slice(0, 2))).toEqual(ABGEWIESEN);
    expect(inhalt(ordner)).toEqual(danach);
  });

  // 4T-003134 (Epic 3E-000488), Review: Jede neue Ordner-Wahl verwirft die
  // alte Bestätigung, auch die abgebrochene.
  it('F10 ein abgebrochener Ordner-Dialog verwirft die alte Bestätigung', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    const vorher = inhalt(ordner);
    const k = kanaele({ rueckfrage: 0 });
    await waehleOrdner(k, ordner);
    // Zweite Ordner-Wahl, im Dialog abgebrochen (Vorgabe der Attrappe).
    expect(await k.handler.get('presentationHtml:chooseFolder')({}, {})).toEqual({
      ok: false,
      canceled: true,
    });
    expect(await schreibe(k, ordner, ZWEI_SEITEN)).toEqual(ABGEWIESEN);
    expect(inhalt(ordner)).toEqual(vorher);
  });

  it('F10 ein an der Eingabe-Prüfung abgewiesener Schreib-Auftrag verbraucht die Bestätigung', async () => {
    const abgewiesen = [
      ['ohne Ordner', (k) => schreibe(k, '', ZWEI_SEITEN)],
      ['ohne Seiten', (k, ordner) => schreibe(k, ordner, [])],
      ['ungültige Seite', (k, ordner) => schreibe(k, ordner, [{ name: 'fremd.html', text: 'x' }])],
    ];
    for (const [name, auftrag] of abgewiesen) {
      const ordner = wegwerf();
      fruehererExport(ordner);
      const vorher = inhalt(ordner);
      const k = kanaele({ rueckfrage: 0 });
      await waehleOrdner(k, ordner);
      expect((await auftrag(k, ordner)).ok, name).toBe(false);
      // Der gültige Auftrag danach ersetzt nicht ohne neue Rückfrage.
      expect(await schreibe(k, ordner, ZWEI_SEITEN), name).toEqual(ABGEWIESEN);
      expect(inhalt(ordner), name).toEqual(vorher);
    }
  });

  // 4T-003134 (Epic 3E-000488), Entscheidung E6 Option b: Scheitert allein das
  // Entfernen der überzähligen Folien-Dateien, gilt der ganze Export als
  // gescheitert. Der Kanal hat kein einspritzbares Dateisystem; das Entfernen
  // der einen überzähligen Datei wird deshalb am Dateisystem-Modul ersetzt.
  it('F11 scheitert nur das Entfernen der überzähligen Seiten, gilt der Export als gescheitert', async () => {
    const ordner = wegwerf();
    fruehererExport(ordner);
    const k = kanaele({ rueckfrage: 0 });
    await waehleOrdner(k, ordner);
    const echtesEntfernen = fs.promises.unlink;
    const entfernen = vi.spyOn(fs.promises, 'unlink').mockImplementation(async (pfad, ...rest) => {
      if (path.basename(String(pfad)) === 'folie-003.html') {
        throw new Error('EPERM: Entfernen nicht erlaubt');
      }
      return echtesEntfernen(pfad, ...rest);
    });
    let antwort;
    try {
      antwort = await schreibe(k, ordner, ZWEI_SEITEN);
    } finally {
      entfernen.mockRestore();
    }
    expect(antwort).toEqual({ ok: false, error: 'EPERM: Entfernen nicht erlaubt' });
    // Die neuen Seiten sind geschrieben, die überzähligen liegen noch da.
    expect(fs.readFileSync(path.join(ordner, 'folie-002.html'), 'utf8')).toBe('<p>2</p>');
    expect(fs.readFileSync(path.join(ordner, 'folie-003.html'), 'utf8')).toBe('alt');
    expect(fs.readFileSync(path.join(ordner, 'folie-004.html'), 'utf8')).toBe('alt');
  });
});

describe('Bausteine des Ziel-Ordners', () => {
  it('sichererOrdnerName ersetzt verbotene Zeichen und faellt auf den Ersatz', () => {
    expect(sichererOrdnerName('A:B/C*-Folien', 'Ersatz')).toBe('A_B_C_-Folien');
    expect(sichererOrdnerName('  ', 'Ersatz')).toBe('Ersatz');
    expect(sichererOrdnerName('..', 'Ersatz')).toBe('Ersatz');
    expect(sichererOrdnerName('Name. ', 'Ersatz')).toBe('Name');
    expect(sichererOrdnerName(null, 'Ersatz')).toBe('Ersatz');
  });

  it('zielOrdner: neu, leer, frueherer Export, fremd', async () => {
    const lesen = (eintraege) => ({ readdir: async () => eintraege });
    const fehlt = {
      readdir: async () => {
        const e = new Error('fehlt');
        e.code = 'ENOENT';
        throw e;
      },
    };
    expect(await zielOrdner('C:\\Z', 'N', fehlt)).toBe('C:\\Z');
    expect(await zielOrdner('C:\\Z', 'N', lesen([]))).toBe('C:\\Z');
    expect(await zielOrdner('C:\\Z', 'N', lesen(['index.html', 'folie-001.html', 'x']))).toBe(
      'C:\\Z',
    );
    expect(await zielOrdner('C:\\Z', 'N', lesen(['index.html']))).toBe(path.join('C:\\Z', 'N'));
  });
});

describe('Registrierung im Hauptprozess', () => {
  it('main.js laedt und registriert die Kanal-Gruppe', () => {
    const main = fs.readFileSync(path.join(WURZEL, 'src/main/main.js'), 'utf8');
    expect(main).toContain("require('./ipc/presentation-export')");
    expect(main).toContain('registerPresentationExportIpc(registriere, ipcDeps);');
  });
});
