// 4T-003456 (Story 4S-001314): Eine vorhandene Datei, deren Bytes die Anwendung
// nicht unverändert zurückschreiben könnte, wird nie überschrieben. Je Schreibweg
// ein Fall mit einer Windows-1252-Datei: Der Weg läuft echt gegen einen
// temporären Ordner, danach sind die Bytes dieselben, und der Weg nennt den
// Grund `keinUtf8`. Das Nachziehen der Verweise beim Umbenennen steht in
// dateien-ohne-utf8-verweise.test.js, die Anzeige im Fenster unter renderer/.
//
// Alles über `require`, damit die Prüfung dieselben Modul-Instanzen trifft wie
// die Kanäle.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { istBearbeitbar, liesZumAnzeigen } = require('../../src/main/documents/text-bytes.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const {
  readAssembledDocument,
  readStateForSave,
} = require('../../src/main/documents/document-parts-io.js');
const { leseEigenstaendig } = require('../../src/main/documents/eigenstaendiger-text.js');
const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const { registerTemplatesIpc } = require('../../src/main/ipc/templates.js');
const { registerAttachmentsIpc } = require('../../src/main/ipc/attachments.js');
const { registerJournalIpc } = require('../../src/main/ipc/area-journals.js');
const { registerIndexViewsIpc } = require('../../src/main/ipc/index-views.js');
const {
  fuehreUebertragAus,
  listeMarkdownDateien,
} = require('../../src/main/ipc/area-journals-uebertrag.js');
const { sucheImBereich } = require('../../src/main/area/area-search.js');
const { createAreaReplace } = require('../../src/main/area/area-replace.js');
const {
  createPlattenSchreibweg,
} = require('../../src/main/workflows/workflow-platten-schreibweg.js');
const { writeBookInfo } = require('../../src/main/books/books.js');
const { BOOK_SETTINGS_FILENAME } = require('../../src/shared/books/book-core.js');
const backlinks = require('../../src/main/backlinks.js');
const { writePartLine, PART_SEP, PART_INFIX } = require('../../src/shared/document-parts.js');

const ordnerListe = [];
afterEach(() => {
  reihe._ruecksetzenFuerPruefungen();
  backlinks.clearAllBufferOverlays();
  for (const d of ordnerListe.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

function ordner() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ohne-utf8-'));
  ordnerListe.push(d);
  return d;
}

// `latin1` und Windows-1252 sind für die Umlaute dieselben Bytes.
const alt = (text) => Buffer.from(text, 'latin1');

function lege(root, rel, inhalt) {
  const p = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt);
  return p;
}

// Führt `weg` aus und belegt, dass die Datei danach Byte für Byte dieselbe ist.
async function unveraendert(pfad, weg) {
  const vorher = fs.readFileSync(pfad);
  const ergebnis = await weg();
  expect(fs.readFileSync(pfad).equals(vorher), path.basename(pfad)).toBe(true);
  return ergebnis;
}

function kanaele(root, { ziel } = {}) {
  const handlers = new Map();
  const handle = (k, fn) => handlers.set(k, fn);
  const historie = [];
  const gemeinsam = {
    dialog: {
      showMessageBox: async () => ({ response: 0 }),
      showSaveDialog: async () => ({ canceled: false, filePath: ziel }),
    },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_w, k) => k,
    getStore: () => null,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    // Die Historie ist an: Auch sie darf nichts festhalten.
    resolveHistoryFor: async () => ({ effective: true }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async (_o, p) => {
      historie.push(p);
      return { ok: true };
    },
  };
  registerFilesIpc(handle, {
    ...gemeinsam,
    isMddPath: (p) => /\.mdd[ab]?$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    recordMddExternalOnOpen: async (_o, p) => {
      historie.push(p);
    },
    saveGuard,
    pushRecent: () => {},
    readAreaLinks: async () => [],
  });
  registerTemplatesIpc(handle, {
    ...gemeinsam,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    resolveTemplatesForWindow: async () => ({
      sources: [{ key: 'eigene', name: '', folder: root }],
    }),
  });
  registerAttachmentsIpc(handle, {
    ...gemeinsam,
    resolveAttachmentsConfig: async () => ({ form: 'neben' }),
    bereinigterQuellName: (name) => name,
    checkTarget: async () => null,
  });
  registerJournalIpc(handle, {
    ...gemeinsam,
    areaOfWindow: () => ({ rootPath: root }),
    broadcast: () => {},
    mddStore: {},
    readAreaJournalsConfig: async () => undefined,
  });
  registerIndexViewsIpc(handle, {
    ...gemeinsam,
    areaRootForEvent: () => root,
    backlinks,
    collectAreaStats: () => null,
    sucheImBereich: () => null,
    gibBereichsVorratFrei: () => {},
    readAreaProfilesConfig: () => null,
    resolveAreaStartPage: () => null,
    meldeDateiAenderung: () => 1,
  });
  const ev = { sender: { id: 1 } };
  const ruf = (kanal, ...args) => handlers.get(kanal)(ev, ...args);
  ruf.historie = historie;
  return ruf;
}

function legeGeteilt(root, grund, rumpfe) {
  return rumpfe.map((rumpf, i) => {
    const nr = String(i + 1).padStart(5, '0');
    const name = i === 0 ? `${grund}.md` : `${grund}${PART_SEP}${PART_INFIX}${nr}.md`;
    const zeile = writePartLine(rumpf.text, { index: i + 1, base: grund }).text;
    // Die Zuordnungs-Zeile trägt ein Zeichen außerhalb von Windows-1252; nur das Ö
    // des Rumpfs steht deshalb als einzelnes Byte da.
    const [vor, ...nach] = zeile.split('Ö');
    const roh = Buffer.concat([
      Buffer.from(vor),
      ...nach.map((s) => Buffer.concat([alt('Ö'), Buffer.from(s)])),
    ]);
    return lege(root, name, rumpf.utf8 === false ? roh : zeile);
  });
}

const TEXT = '# Grüße\n\nEin Satz über Öl.\n';

describe('Maßstab: Lesen als UTF-8 und Zurückschreiben ergibt dieselben Bytes', () => {
  // Die Prüfung im Programm nutzt `isUtf8`; hier steht der Vergleich selbst.
  const hinUndRueck = (bytes) => Buffer.from(bytes.toString('utf8'), 'utf8').equals(bytes);
  const faelle = {
    leer: Buffer.alloc(0),
    ASCII: Buffer.from('abc'),
    Umlaute: Buffer.from(TEXT),
    'Marke am Anfang': Buffer.from(`\uFEFF${TEXT}`),
    'echtes Ersatzzeichen': Buffer.from('a \uFFFD b'),
    Emoji: Buffer.from('😀'),
    'Windows-1252': alt(TEXT),
    'UTF-16 mit Marke': Buffer.from(`\uFEFF${TEXT}`, 'utf16le'),
    'abgeschnittene Folge': Buffer.from([0x61, 0xe2, 0x82]),
    'überlange Folge': Buffer.from([0xc0, 0xaf]),
    'einzelne Ersatzstelle': Buffer.from([0xed, 0xa0, 0x80]),
    'oberhalb von U+10FFFF': Buffer.from([0xf4, 0x90, 0x80, 0x80]),
    PNG: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  };
  it.each(Object.entries(faelle))('%s', (_name, bytes) => {
    expect(istBearbeitbar(bytes)).toBe(hinUndRueck(bytes));
  });

  it('alle Folgen aus zwei Bytes, dazu gestreute aus vier', () => {
    const abweichend = [];
    const vergleiche = (bytes) => {
      if (bytes.includes(0)) return;
      if (istBearbeitbar(bytes) !== hinUndRueck(bytes)) abweichend.push(bytes.toString('hex'));
    };
    for (let a = 0; a < 256; a++) for (let b = 0; b < 256; b++) vergleiche(Buffer.from([a, b]));
    // Fester Startwert, damit ein roter Lauf wiederholbar ist.
    let z = 3456;
    for (let n = 0; n < 50000; n++) {
      const folge = [];
      for (let k = 0; k < 4; k++) {
        z = (Math.imul(z, 1103515245) + 12345) >>> 0;
        folge.push(z >>> 24);
      }
      vergleiche(Buffer.from(folge));
    }
    expect(abweichend).toEqual([]);
  });

  it('ein Null-Byte macht jede Datei nicht bearbeitbar', () => {
    expect(istBearbeitbar(Buffer.from([0x61, 0x00, 0x62]))).toBe(false);
  });

  it('Anzeige: Text ohne Marke, einheitliche Zeilenenden, dazu die Auskunft', async () => {
    const d = ordner();
    const gut = lege(d, 'gut.md', '\uFEFFa\r\nb\rc\n');
    expect(await liesZumAnzeigen(gut)).toEqual({ text: 'a\nb\nc\n', bearbeitbar: true });
    const schlecht = lege(d, 'schlecht.md', alt('Öl\n'));
    expect(await liesZumAnzeigen(schlecht)).toEqual({ text: '\uFFFDl\n', bearbeitbar: false });
  });
});

describe('Öffnen und Speichern', () => {
  it('Öffnen: lesbar, als nur lesend gemeldet, ohne Eintrag in der Historie', async () => {
    const d = ordner();
    const datei = lege(d, 'Alt.md', alt(TEXT));
    const ruf = kanaele(d);
    const r = await unveraendert(datei, () => ruf('file:read', datei));
    expect(r).toMatchObject({ ok: true, nurLesen: 'keinUtf8' });
    expect(r.content).toContain('Ein Satz');
    expect(ruf.historie).toEqual([]);
  });

  it('gültiges UTF-8 mit Marke öffnet ohne Einschränkung und speichert', async () => {
    const d = ordner();
    const datei = lege(d, 'Neu.md', `\uFEFF${TEXT}`);
    const ruf = kanaele(d);
    const r = await ruf('file:read', datei);
    expect(r.ok).toBe(true);
    expect(r.nurLesen).toBeFalsy();
    const s = await ruf('file:save', datei, `${r.content}mehr\n`, { expected: r.content });
    expect(s).toMatchObject({ ok: true });
    expect(fs.readFileSync(datei, 'utf8')).toBe(`${TEXT}mehr\n`);
  });

  it.each([
    ['mit erwartetem Stand', { expected: TEXT }],
    ['erzwungen', { force: true, expected: TEXT }],
    ['ohne Angabe', undefined],
  ])('Speichern %s wird abgewiesen', async (_name, opts) => {
    const d = ordner();
    const datei = lege(d, 'Alt.md', alt(TEXT));
    const ruf = kanaele(d);
    const r = await unveraendert(datei, () => ruf('file:save', datei, 'neuer Text\n', opts));
    expect(r).toMatchObject({ ok: false, code: 'keinUtf8' });
    expect(ruf.historie).toEqual([]);
    expect(fs.readdirSync(d)).toEqual(['Alt.md']);
  });

  it('eine Datei mit Null-Byte, eine Bild-Datei und UTF-16 werden ebenso abgewiesen', async () => {
    const d = ordner();
    const ruf = kanaele(d);
    const utf16 = Buffer.from(`\uFEFF${TEXT}`, 'utf16le');
    for (const bytes of [Buffer.from('a\0b'), Buffer.from([0x89, 0x50, 0x4e, 0x47]), utf16]) {
      const datei = lege(d, 'X.md', bytes);
      const r = await unveraendert(datei, () => ruf('file:save', datei, 'neu'));
      expect(r).toMatchObject({ ok: false, code: 'keinUtf8' });
    }
  });

  it('«Speichern unter…» über eine vorhandene Datei ohne UTF-8 wird abgewiesen', async () => {
    const d = ordner();
    const ziel = lege(d, 'Alt.md', alt(TEXT));
    const ruf = kanaele(d, { ziel });
    const r = await unveraendert(ziel, () => ruf('file:saveAs', 'Neu.md', 'neuer Text\n'));
    expect(r).toMatchObject({ ok: false, code: 'keinUtf8' });
  });
});

describe('Geteilte Dokumente', () => {
  const dreiTeile = (d) =>
    legeGeteilt(d, 'Gross', [
      { text: '# Gross\n\nAnfang\n' },
      { text: 'Mitte über Öl\n', utf8: false },
      { text: 'Ende\n' },
    ]);

  it('ein Teil ohne UTF-8 macht das ganze Dokument nur lesbar und nennt den Teil', async () => {
    const d = ordner();
    const [kopf, teil] = dreiTeile(d);
    const doc = await readAssembledDocument(kopf, fs.readFileSync(kopf, 'utf8'));
    expect(doc.keinUtf8).toEqual([teil]);
    expect(await kanaele(d)('file:read', kopf)).toMatchObject({ ok: true, nurLesen: 'keinUtf8' });
    expect(await readStateForSave(kopf)).toMatchObject({ ok: false, code: 'keinUtf8', pfad: teil });
  });

  it('Speichern schreibt keinen Teil, auch keinen gültigen', async () => {
    const d = ordner();
    const pfade = dreiTeile(d);
    const vorher = pfade.map((p) => fs.readFileSync(p));
    const r = await kanaele(d)('file:save', pfade[0], '# Gross\n\nalles neu\n');
    expect(r).toMatchObject({ ok: false, code: 'keinUtf8' });
    expect(pfade.map((p, i) => fs.readFileSync(p).equals(vorher[i]))).toEqual([true, true, true]);
  });
});

describe('Geteilte Dokumente: Vereinen und Anlage', () => {
  const lage = (d) =>
    legeGeteilt(d, 'Gross', [
      { text: '# Gross\n\nAnfang\n' },
      { text: 'Mitte über Öl\n', utf8: false },
    ]);

  it('Vereinen der Teile wird abgewiesen, kein Teil verschwindet', async () => {
    const d = ordner();
    const pfade = lage(d);
    const vorher = pfade.map((p) => fs.readFileSync(p));
    const r = await kanaele(d)('parts:rejoin', pfade[0]);
    expect(r).toMatchObject({ ok: false, code: 'keinUtf8' });
    expect(pfade.map((p, i) => fs.readFileSync(p).equals(vorher[i]))).toEqual([true, true]);
  });

  it('als Anlage abgelegt: abgewiesen; eine ungeteilte Datei wird Byte für Byte kopiert', async () => {
    const d = ordner();
    const [kopf] = lage(d);
    const notiz = lege(d, 'Notiz.md', '# Notiz\n');
    const einzeln = lege(d, 'Einzeln.md', alt(TEXT));
    const ruf = kanaele(d);
    const lege2 = (quellPfad) =>
      ruf('attachment:store', {
        dokumentPfad: notiz,
        quellPfad,
        name: path.basename(quellPfad),
      });
    const zahl = fs.readdirSync(d).length;
    expect(await lege2(kopf)).toEqual({ ok: false, error: 'keinUtf8' });
    expect(fs.readdirSync(d)).toHaveLength(zahl);
    const anlage = await lege2(einzeln);
    expect(anlage).toMatchObject({ ok: true });
    expect(fs.readFileSync(anlage.pfad).equals(alt(TEXT))).toBe(true);
  });

  // Ein Virenscanner oder eine Synchronisation sperrt die Datei zwischen den
  // beiden Lesevorgängen: gelesen als Bytes, danach als Text nicht mehr.
  it('scheitert das zweite Lesen, nennt der Weg den Fehler, und keine Anlage entsteht', async () => {
    const d = ordner();
    const [kopf] = lage(d);
    const notiz = lege(d, 'Notiz.md', '# Notiz\n');
    const zahl = fs.readdirSync(d).length;
    const lies = fs.promises.readFile;
    let gesperrt = 0;
    const spion = vi.spyOn(fs.promises, 'readFile').mockImplementation(async (pfad, art) => {
      if (pfad === kopf && art === 'utf8' && gesperrt++ === 0) {
        throw Object.assign(new Error('EBUSY: gesperrt'), { code: 'EBUSY' });
      }
      return lies.call(fs.promises, pfad, art);
    });
    try {
      expect(await leseEigenstaendig(kopf)).toMatchObject({ ok: false, code: 'EBUSY' });
      expect(gesperrt).toBe(1);
      gesperrt = 0;
      const r = await kanaele(d)('attachment:store', {
        dokumentPfad: notiz,
        quellPfad: kopf,
        name: path.basename(kopf),
      });
      expect(r).toEqual({ ok: false, error: 'EBUSY: gesperrt' });
    } finally {
      spion.mockRestore();
    }
    expect(fs.readdirSync(d)).toHaveLength(zahl);
  });
});

describe('Weitere Schreibwege', () => {
  it('Angaben eines Buches ändern wird abgewiesen', async () => {
    const d = ordner();
    const datei = lege(d, 'Reise/Reise.md', alt('---\ntitle: Öl\n---\n# Reise\n'));
    const einstellungen = { schemaVersion: 1, book: { file: 'Reise.md' }, chapters: [] };
    lege(d, `Reise/${BOOK_SETTINGS_FILENAME}`, JSON.stringify(einstellungen));
    const r = await unveraendert(datei, () =>
      writeBookInfo(path.join(d, 'Reise'), { author: 'Wer' }),
    );
    // Das Fenster wertet `error` aus (settings-buch-angaben.js).
    expect(r).toEqual({ ok: false, error: 'keinUtf8' });
  });

  it('Ersetzen im Bereich nennt die Datei und schreibt die übrigen', async () => {
    const d = ordner();
    const schlecht = lege(d, 'Alt.md', alt('Notiz über Öl\n'));
    const gut = lege(d, 'Gut.md', 'Notiz über Öl\n');
    const { ersetzeImBereich } = createAreaReplace({
      resolveHistoryFor: async () => ({ effective: false }),
      recordMddOnSave: async () => ({ ok: true }),
    });
    // Der Bezugs-Stand entsteht im Suchlauf, wie im Betrieb.
    await sucheImBereich(d, { muster: 'Notiz', flags: 'gm', generation: 1 });
    const r = await unveraendert(schlecht, () =>
      ersetzeImBereich(d, {
        muster: 'Notiz',
        flags: 'gm',
        ersetzung: 'Merk',
        dateien: [schlecht, gut].map((pfad) => ({ pfad, offsets: [0] })),
      }),
    );
    expect(r.geaendert).toEqual([{ pfad: gut, anzahl: 1 }]);
    expect(r.fehlgeschlagen).toEqual([expect.objectContaining({ pfad: schlecht })]);
    expect(JSON.stringify(r.fehlgeschlagen)).toContain('keinUtf8');
  });

  it('Workflow-Schritt endet als Fehlschlag `keinUtf8` und nennt die Datei', async () => {
    const d = ordner();
    const datei = lege(d, 'Alt.md', alt(TEXT));
    const weg = createPlattenSchreibweg({
      resolveHistoryFor: async () => ({ effective: false }),
      recordMddOnSave: async () => {},
      meldeDateiAenderung: () => 0,
    });
    const r = await unveraendert(datei, () =>
      weg.schreibeBearbeitung({ owner: {}, root: d }, { abs: datei, rel: 'Alt.md' }, (t) => ({
        ok: true,
        text: `${t}mehr\n`,
      })),
    );
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toContain('keinUtf8');
    expect(JSON.stringify(r)).toContain('Alt.md');
  });

  it('Aufgabe abhaken (Tafel, Abfrage) wird abgewiesen', async () => {
    const d = ordner();
    const datei = lege(d, 'Alt.md', alt('# Öl\n\n- [ ] Aufgabe\n'));
    const r = await unveraendert(datei, () =>
      kanaele(d)('task:applyLineEdit', {
        filePath: datei,
        line: 3,
        expectedText: '- [ ] Aufgabe',
        newText: '- [x] Aufgabe',
      }),
    );
    expect(r).toEqual({ ok: false, reason: 'keinUtf8', message: 'save.notUtf8' });
  });

  it('Eigenschaft eines Ereignisses ändern wird abgewiesen', async () => {
    const d = ordner();
    const datei = lege(d, 'Alt.md', alt('---\ntitel: Öl\nevent-start: 2026-11-26\n---\n\nText\n'));
    const r = await unveraendert(datei, () =>
      kanaele(d)('events:applyFrontmatterEdit', {
        filePath: datei,
        updates: { 'event-start': '2026-11-27' },
      }),
    );
    expect(r).toEqual({ ok: false, reason: 'keinUtf8', message: 'save.notUtf8' });
  });

  it('Journal-Einträge ergänzen: einzeln abgewiesen, gesammelt genannt', async () => {
    const d = ordner();
    const eintrag = '---\ndatum: 2026-11-27\n---\n\nÖl.\n';
    const datei = lege(d, 'Journal/2026-11-27.md', alt(eintrag));
    const gut = lege(d, 'Journal/2026-11-26.md', eintrag);
    const ruf = kanaele(d);
    const properties = { stimmung: 'gut' };
    const einzeln = await unveraendert(datei, () =>
      ruf('journals:ergaenzeProperties', { relPath: 'Journal/2026-11-27.md', properties }),
    );
    expect(einzeln).toMatchObject({ ok: false, error: 'keinUtf8' });
    const gesammelt = await unveraendert(datei, () =>
      ruf('journals:ergaenzePropertiesBatch', {
        eintraege: ['2026-11-27', '2026-11-26'].map((t) => ({
          relPath: `Journal/${t}.md`,
          properties,
        })),
      }),
    );
    expect(gesammelt).toMatchObject({
      ok: true,
      geaendert: 1,
      fehler: 1,
      keinUtf8: ['Journal/2026-11-27.md'],
    });
    expect(fs.readFileSync(gut, 'utf8')).toContain('stimmung: gut');
  });

  it.each([
    ['die Quelle', '2026-11-12'],
    ['das Ziel', '2026-11-15'],
  ])('Übertrag offener Aufgaben: %s ohne UTF-8, beide Einträge bleiben', async (_n, tag) => {
    const d = ordner();
    const texte = {
      '2026-11-12': '# Öl\n- [ ] offen\n',
      '2026-11-15': '# Öl\n',
    };
    const pfade = Object.entries(texte).map(([t, text]) =>
      lege(d, `Journal/${t}.md`, t === tag ? alt(text) : text),
    );
    const vorher = pfade.map((p) => fs.readFileSync(p));
    const journal = {
      id: 'tag',
      granularity: 'day',
      folderPattern: 'Journal',
      namePattern: '{{date::yyyy-MM-dd}}',
    };
    const r = await fuehreUebertragAus(
      {
        bereich: { rootPath: d },
        fenster: null,
        leseJournalsKonfig: async () => ({ journals: [journal] }),
        listeEintraege: listeMarkdownDateien,
        istDatei: async (abs) => fs.existsSync(abs) && fs.statSync(abs).isFile(),
        groesse: async (abs) => fs.statSync(abs).size,
        leseDatei: async (abs) => fs.readFileSync(abs, 'utf8'),
        pufferTexte: () => [],
        einstellungen: () => ({}),
      },
      { journalId: 'tag', periodStartMs: new Date(2026, 10, 15).getTime() },
    );
    expect(r).toEqual({ ok: false, grund: 'keinUtf8', eintrag: tag });
    expect(pfade.map((p, i) => fs.readFileSync(p).equals(vorher[i]))).toEqual([true, true]);
  });

  it('aus einer Vorlage ohne UTF-8 entsteht kein Text', async () => {
    const d = ordner();
    lege(d, 'Vorlage.md', alt(TEXT));
    const r = await kanaele(d)('templates:read', { relPath: 'Vorlage.md' });
    expect(r).toEqual({ ok: false, error: 'keinUtf8' });
  });
});

describe('Verwaltungsdateien der Anwendung', () => {
  // Ein beschädigtes Verzeichnis der Entwürfe oder ein beschädigter Zähler wird
  // neu gebildet; die Abweisung würde dort das Sichern der Entwürfe sperren.
  it('`stelltSichWiederHer` ersetzt, ohne die Angabe wird abgewiesen', async () => {
    const d = ordner();
    const datei = lege(d, 'Verzeichnis.json', alt('{"ö":'));
    const ersetze = (mehr) =>
      reihe.inDerReihe([datei], () =>
        reihe.ersetzeVerglichen(datei, '{}', { keinBereichsDokument: true, ...mehr }),
      );
    const ohne = await unveraendert(datei, () => ersetze({}));
    expect(JSON.stringify(ohne)).toContain('keinUtf8');
    await ersetze({ stelltSichWiederHer: true });
    expect(fs.readFileSync(datei, 'utf8')).toBe('{}');
  });
});
