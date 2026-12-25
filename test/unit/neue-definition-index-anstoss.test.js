// 4T-003401 (Nachtrag Fehler-Release 2): Eine neue Datei mit Tabellen-Definition
// über «Neue Datei aus Vorlage…» (`templates:createFile`) und über das Ablegen
// als Anlage (`attachment:store`) wurde abgewiesen, solange der Ordner nie
// eingelesen war (Grund `unavailable`) oder gerade eingelesen wurde, weil
// beide Wege das Einlesen nicht anstießen. Seither stoßen sie es an und warten
// begrenzt; bleibt die Auskunft aus, bleibt es bei der Abweisung.
//
// Nachtrag zu 4T-003401: Dieselbe Lücke hatten im offenen Bereich alle vier
// Wege, auf denen eine solche Datei entsteht, also dazu das Kopieren im
// Bereichs-Panel (`area:copyFile`) und der Kalender-Eintrag aus einer Vorlage
// (`journals:createEntry`), solange der Bereich nicht oder gerade eingelesen
// wurde. Ohne Bereich verlangen diese beiden einen Bereich und sind nicht
// betroffen (Gegenprobe G1). Eine Rolle ohne «Definition ändern» bleibt auf
// jedem Weg abgewiesen (R1 bis R4).
//
// Geprüft wird am echten Handler mit dem echten Schutz der Definition samt
// Umschlag wie in der Verdrahtung (`app/wiring.js`) und echter Rechte-Auflösung.
// Nachgebildet ist allein der Index: eine Tafel je Wurzel, deren Wurzel mit
// derselben Funktion bestimmt wird wie in `index/datenbank-bestand.js`
// (`resolveRootInfo`). Ein Anstoß an einer anderen Wurzel als der, an der der
// Schutz fragt, machte die Sicht deshalb nie bereit.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { INDEX_WARTE_ZEITLIMIT } from '../zeitlimits.js';
import { aufraeumen, bereich, sichtVon, tDe } from './eingriffs-schutz-helfer.js';

const require = createRequire(import.meta.url);
const { registerAttachmentsIpc } = require('../../src/main/ipc/attachments.js');
const { registerTemplatesIpc } = require('../../src/main/ipc/templates.js');
const { registerAreaCopyIpc } = require('../../src/main/ipc/area-copy.js');
// Der Kalender-Eintrag über die Registrierung der Bereichs-Funktionen, damit
// die Weitergabe des Index-Moduls dort mitgeprüft ist.
const { registerAreaFeaturesIpc } = require('../../src/main/ipc/area-features.js');
const {
  erzeugeDefinitionsSchutz,
  mitBereichsWurzel,
} = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');
const { resolveRootInfo } = require('../../src/main/index/store.js');

afterEach(aufraeumen);

const TABELLE = [
  '---',
  'db-table:',
  '  name: Archiv',
  '  fields:',
  '    - name: titel',
  '      type: string',
  '---',
  '',
  '# Archiv',
  '',
].join('\n');
const GEWOEHNLICH = '---\ntitel: x\n---\n# Gewöhnlich\n';

// Zeit bis zur Bereitschaft eines angestoßenen Index in der Nachbildung.
const AUFBAU_MS = 60;

// Der Index der Nachbildung: Status je Wurzel. `ankommt: false` heißt, ein
// angestoßener Aufbau wird nie fertig; `laeuft` legt Wurzeln an, deren Aufbau
// schon läuft und nach `AUFBAU_MS` fertig wird.
function index({ ankommt = true, laeuft = [] } = {}) {
  const tafel = new Map();
  const anstoesse = [];
  const fertig = (root) =>
    setTimeout(() => {
      if (tafel.get(root) === 'indexing') tafel.set(root, 'ready');
    }, AUFBAU_MS);
  for (const w of laeuft) {
    tafel.set(path.resolve(w), 'indexing');
    fertig(path.resolve(w));
  }
  const backlinks = {
    // Wie `ensureIndexForDemand`: ohne Datei und Wurzel oder ohne Halter nichts.
    ensureIndexForDemand(filePath, ownerKey, areaRoot) {
      if ((!filePath && !areaRoot) || !ownerKey) return;
      const { root } = resolveRootInfo(filePath, areaRoot);
      anstoesse.push({ root, ownerKey });
      if (tafel.has(root)) return;
      tafel.set(root, 'indexing');
      if (ankommt) fertig(root);
    },
  };
  const status = (root) => tafel.get(path.resolve(root)) || 'unavailable';
  // Wie `datenbankSicht(pfad, wurzel, { ohnePuffer: true })`.
  const tabellenSicht = (pfad, wurzel) => {
    const { root } = resolveRootInfo(pfad, wurzel);
    const s = root ? status(root) : 'unavailable';
    return s === 'ready' ? { status: s, meta: { wurzel: root } } : { status: s, meta: null };
  };
  return { backlinks, anstoesse, tabellenSicht, status };
}

// Beide Kanäle am echten Handler. `wurzel` null heißt: Fenster ohne Bereich.
function kanaele(b, idx, { wurzel = null, benutzer = 'max', ablageForm = 'neben' } = {}) {
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: (w) =>
      idx.status(w) === 'ready'
        ? { status: 'ready', sicht: sichtVon(w) }
        : { status: idx.status(w), sicht: null },
    fsp: fs.promises,
    herkunft: () => ({ benutzer, rechner: 'pc' }),
  });
  const schutz = erzeugeDefinitionsSchutz({
    tabellenSicht: idx.tabellenSicht,
    rechteFuer,
    erweiterungAktiv: () => true,
  });
  const handlers = new Map();
  const handle = (k, fn) => handlers.set(k, fn);
  const gemeinsam = {
    dialog: {},
    shell: {},
    senderWindow: () => ({ id: 7 }),
    areaOfWindow: () => (wurzel ? { rootPath: wurzel, name: 'Bereich' } : null),
    tForWindow: (_w, k) => tDe(k),
    getStore: () => null,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    definitionsSchutz: mitBereichsWurzel(schutz, () => (wurzel ? [wurzel] : [])),
    backlinks: idx.backlinks,
  };
  registerAttachmentsIpc(handle, {
    ...gemeinsam,
    resolveAttachmentsConfig: async () => ({ form: ablageForm }),
    bereinigterQuellName: (name) => name,
    checkTarget: async () => null,
  });
  registerTemplatesIpc(handle, {
    ...gemeinsam,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    resolveTemplatesForWindow: async () => ({ sources: [] }),
  });
  registerAreaCopyIpc(handle, gemeinsam);
  registerAreaFeaturesIpc(handle, {
    ...gemeinsam,
    broadcast: () => {},
    readAreaJournalsConfig: async () => undefined,
    resolveHistoryFor: async () => ({ effective: false }),
  });
  const ev = { sender: { id: 7 } };
  return (kanal, ...args) => handlers.get(kanal)(ev, ...args);
}

const vorlage = (ruf, ordner, name, content) =>
  ruf('templates:createFile', { dirPath: ordner, name, content });
const ablegen = (ruf, dokument, name, text) =>
  ruf('attachment:store', {
    dokumentPfad: dokument,
    daten: new Uint8Array(Buffer.from(text, 'utf8')),
    name,
    endung: 'md',
  });
const kopieren = (ruf, quelle) => ruf('area:copyFile', quelle);
const eintrag = (ruf, relPath, content) => ruf('journals:createEntry', { relPath, content });

// Die vier Wege im Bereich `b`, je mit einer Datei mit Tabellen-Definition und
// der Datei, die dabei entsteht. Die Quelle des Kopierens ist `Archiv.md`, die
// Kopie heißt `Archiv-1.md`.
const VIER_WEGE = [
  ['Vorlage', (ruf, b) => vorlage(ruf, b.abs('Sub'), 'Vorlage.md', TABELLE), 'Sub/Vorlage.md'],
  ['Ablegen', (ruf, b) => ablegen(ruf, b.abs('Notiz.md'), 'Abgelegt.md', TABELLE), 'Abgelegt.md'],
  [
    'Kopieren',
    (ruf, b) => {
      b.schreibe('Archiv.md', TABELLE);
      return kopieren(ruf, b.abs('Archiv.md'));
    },
    'Archiv-1.md',
  ],
  ['Kalender', (ruf) => eintrag(ruf, 'Journal/2026-12-23.md', TABELLE), 'Journal/2026-12-23.md'],
];

describe('Neue Datei mit Tabellen-Definition ohne offenen Bereich (4T-003401)', () => {
  it('N1 Ordner nie eingelesen: Vorlage und Ablegen stoßen das Einlesen an, die Dateien entstehen', async () => {
    const b = bereich({ mitDatenbank: false });
    const idx = index();
    const ruf = kanaele(b, idx);
    const v = await vorlage(ruf, b.wurzel, 'Archiv.md', TABELLE);
    expect(v).toMatchObject({ ok: true });
    expect(b.da('Archiv.md')).toBe(true);
    const a = await ablegen(ruf, b.abs('Notiz.md'), 'Archiv2.md', TABELLE);
    expect(a).toMatchObject({ ok: true });
    expect(b.da('Archiv2.md')).toBe(true);
    // Angestoßen an der Wurzel, an der der Schutz fragt, im Namen des Fensters.
    expect(idx.anstoesse[0]).toEqual({ root: path.resolve(b.wurzel), ownerKey: '7:demand' });
  });

  it('N2 während des Einlesens: Vorlage und Ablegen warten, die Dateien entstehen', async () => {
    const b = bereich({ mitDatenbank: false });
    const ruf = kanaele(b, index({ laeuft: [b.wurzel] }));
    expect(await vorlage(ruf, b.wurzel, 'Archiv.md', TABELLE)).toMatchObject({ ok: true });
    expect(b.da('Archiv.md')).toBe(true);
    const b2 = bereich({ mitDatenbank: false });
    const ruf2 = kanaele(b2, index({ laeuft: [b2.wurzel] }));
    expect(await ablegen(ruf2, b2.abs('Notiz.md'), 'Archiv.md', TABELLE)).toMatchObject({
      ok: true,
    });
    expect(b2.da('Archiv.md')).toBe(true);
  });

  it(
    'N3 Auskunft bleibt aus: nach Ablauf der Frist weiter abgewiesen, keine Datei',
    async () => {
      const b = bereich({ mitDatenbank: false });
      const ruf = kanaele(b, index({ ankommt: false }));
      const beginn = Date.now();
      const v = await vorlage(ruf, b.wurzel, 'Archiv.md', TABELLE);
      const dauerVorlage = Date.now() - beginn;
      expect(v).toMatchObject({ ok: false, error: 'databaseDefine' });
      expect(v.urteil).toMatchObject({ code: 'defineRechteNichtBestimmbar', grund: 'indexing' });
      expect(b.da('Archiv.md')).toBe(false);
      const mitte = Date.now();
      const a = await ablegen(ruf, b.abs('Notiz.md'), 'Archiv.md', TABELLE);
      const dauerAblegen = Date.now() - mitte;
      expect(a).toMatchObject({ ok: false, error: 'databaseDefine' });
      expect(b.da('Archiv.md')).toBe(false);
      // Begrenzt gewartet: rund drei Sekunden, nicht unbegrenzt.
      for (const dauer of [dauerVorlage, dauerAblegen]) {
        expect(dauer).toBeGreaterThanOrEqual(2900);
        expect(dauer).toBeLessThan(6000);
      }
    },
    INDEX_WARTE_ZEITLIMIT,
  );

  it('N4 gewöhnliche Datei: entsteht sofort, ohne das Einlesen anzustoßen', async () => {
    const b = bereich({ mitDatenbank: false });
    const idx = index({ ankommt: false });
    const ruf = kanaele(b, idx);
    expect(await vorlage(ruf, b.wurzel, 'Brief.md', GEWOEHNLICH)).toMatchObject({ ok: true });
    expect(await ablegen(ruf, b.abs('Notiz.md'), 'Brief2.md', GEWOEHNLICH)).toMatchObject({
      ok: true,
    });
    expect(b.da('Brief.md') && b.da('Brief2.md')).toBe(true);
    expect(idx.anstoesse).toEqual([]);
  });

  it('N5 Ablegen in den Ordner je Dokument: angestoßen am Ordner des Dokuments, die Datei entsteht', async () => {
    const b = bereich({ mitDatenbank: false });
    const idx = index();
    const ruf = kanaele(b, idx, { ablageForm: 'dokument' });
    expect(await ablegen(ruf, b.abs('Notiz.md'), 'Archiv.md', TABELLE)).toMatchObject({ ok: true });
    expect(b.da('Notiz/Archiv.md')).toBe(true);
    expect(idx.anstoesse[0].root).toBe(path.resolve(b.wurzel));
  });
});

describe('Neue Datei mit Tabellen-Definition im Bereich während des Einlesens (4T-003401)', () => {
  it('B1 nach dem Warten urteilt der Schutz streng: max abgewiesen, vera legt an', async () => {
    const b = bereich();
    const max = kanaele(b, index({ laeuft: [b.wurzel] }), { wurzel: b.wurzel });
    const v = await vorlage(max, b.abs('DB'), 'Archiv.md', TABELLE);
    expect(v).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(v.urteil).toMatchObject({ code: 'defineNichtErlaubt', rolle: 'assistant' });
    expect(b.da('DB/Archiv.md')).toBe(false);
    const vera = kanaele(b, index({ laeuft: [b.wurzel] }), { wurzel: b.wurzel, benutzer: 'vera' });
    expect(await vorlage(vera, b.abs('DB'), 'Archiv.md', TABELLE)).toMatchObject({ ok: true });
    b.schreibe('DB/Notiz.md', '# Notiz\n');
    const veraAblage = kanaele(b, index({ laeuft: [b.wurzel] }), {
      wurzel: b.wurzel,
      benutzer: 'vera',
    });
    expect(
      await ablegen(
        veraAblage,
        b.abs('DB/Notiz.md'),
        'Archiv3.md',
        TABELLE.replace('name: Archiv', 'name: Archiv3'),
      ),
    ).toMatchObject({ ok: true });
    expect(b.da('DB/Archiv3.md')).toBe(true);
  });
});

describe('Kopieren und Kalender-Eintrag ohne offenen Bereich (4T-003401, Gegenprobe)', () => {
  it('G1 nie eingelesen und während des Einlesens: beide verlangen einen Bereich, nichts angestoßen', async () => {
    for (const laeuft of [false, true]) {
      const b = bereich({ mitDatenbank: false });
      b.schreibe('Archiv.md', TABELLE);
      const idx = index({ laeuft: laeuft ? [b.wurzel] : [] });
      const ruf = kanaele(b, idx);
      expect(await kopieren(ruf, b.abs('Archiv.md'))).toEqual({ ok: false, error: 'no area' });
      expect(await eintrag(ruf, 'Journal/2026-12-23.md', TABELLE)).toEqual({
        ok: false,
        error: 'no area',
      });
      expect(b.da('Archiv-1.md') || b.da('Journal/2026-12-23.md')).toBe(false);
      expect(idx.anstoesse).toEqual([]);
    }
  });
});

describe('Neue Datei mit Tabellen-Definition im offenen Bereich, alle vier Wege (4T-003401)', () => {
  // Je Weg ein eigener Bereich und Index, damit kein Weg vom Anstoß eines
  // anderen profitiert.
  it.each(VIER_WEGE)(
    'B2 Bereich nie eingelesen, %s: stößt das Einlesen am Bereich an, die Datei entsteht',
    async (_name, weg, datei) => {
      const b = bereich({ mitDatenbank: false });
      const idx = index();
      expect(await weg(kanaele(b, idx, { wurzel: b.wurzel }), b)).toMatchObject({ ok: true });
      expect(b.da(datei)).toBe(true);
      expect(idx.anstoesse[0]).toEqual({ root: path.resolve(b.wurzel), ownerKey: '7:demand' });
    },
  );

  it.each(VIER_WEGE)(
    'B3 Bereich während des Einlesens, %s: wartet, die Datei entsteht',
    async (_name, weg, datei) => {
      const b = bereich({ mitDatenbank: false });
      const ruf = kanaele(b, index({ laeuft: [b.wurzel] }), { wurzel: b.wurzel });
      expect(await weg(ruf, b)).toMatchObject({ ok: true });
      expect(b.da(datei)).toBe(true);
    },
  );

  it(
    'B4 Auskunft bleibt aus: Kopieren und Kalender nach Ablauf der Frist weiter abgewiesen',
    async () => {
      const b = bereich({ mitDatenbank: false });
      b.schreibe('Archiv.md', TABELLE);
      const ruf = kanaele(b, index({ ankommt: false }), { wurzel: b.wurzel });
      for (const weg of [
        () => kopieren(ruf, b.abs('Archiv.md')),
        () => eintrag(ruf, 'Journal/2026-12-23.md', TABELLE),
      ]) {
        const beginn = Date.now();
        const r = await weg();
        const dauer = Date.now() - beginn;
        expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
        expect(dauer).toBeGreaterThanOrEqual(2900);
        expect(dauer).toBeLessThan(6000);
      }
      expect(b.da('Archiv-1.md') || b.da('Journal/2026-12-23.md')).toBe(false);
    },
    INDEX_WARTE_ZEITLIMIT,
  );
});

// Rechte eingerichtet, Bereich nie eingelesen: Nach dem Anstoß urteilt der
// Schutz; max (Rolle assistant ohne «Definition ändern» an der neuen Tabelle)
// bleibt auf jedem Weg abgewiesen.
describe('Rolle ohne «Definition ändern» bleibt auf jedem Weg abgewiesen (4T-003401)', () => {
  const abgewiesen = (r) => {
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(r.urteil).toMatchObject({ code: 'defineNichtErlaubt', rolle: 'assistant' });
  };
  const maxIm = (b) => kanaele(b, index(), { wurzel: b.wurzel });

  it('R1 Neue Datei aus Vorlage', async () => {
    const b = bereich();
    abgewiesen(await vorlage(maxIm(b), b.abs('DB'), 'Archiv.md', TABELLE));
    expect(b.da('DB/Archiv.md')).toBe(false);
  });

  it('R2 Ablegen als Anlage', async () => {
    const b = bereich();
    b.schreibe('DB/Notiz.md', '# Notiz\n');
    abgewiesen(await ablegen(maxIm(b), b.abs('DB/Notiz.md'), 'Archiv.md', TABELLE));
    expect(b.da('DB/Archiv.md')).toBe(false);
  });

  it('R3 Kopieren im Bereichs-Panel', async () => {
    const b = bereich();
    abgewiesen(await kopieren(maxIm(b), b.abs('DB/Library.md')));
    expect(b.da('DB/Library-1.md')).toBe(false);
  });

  it('R4 Kalender-Eintrag aus Vorlage', async () => {
    const b = bereich();
    abgewiesen(await eintrag(maxIm(b), 'DB/Journal/2026-12-23.md', TABELLE));
    expect(b.da('DB/Journal/2026-12-23.md')).toBe(false);
  });

  const veraIm = (b) => kanaele(b, index(), { wurzel: b.wurzel, benutzer: 'vera' });

  it('R5 Gegenprobe vera, Kopieren: die Kopie entsteht nach dem Anstoß', async () => {
    const b = bereich();
    expect(await kopieren(veraIm(b), b.abs('DB/Library.md'))).toMatchObject({ ok: true });
    expect(b.da('DB/Library-1.md')).toBe(true);
  });

  it('R6 Gegenprobe vera, Kalender-Eintrag: der Eintrag entsteht nach dem Anstoß', async () => {
    const b = bereich();
    expect(await eintrag(veraIm(b), 'DB/Journal/2026-12-23.md', TABELLE)).toMatchObject({
      ok: true,
    });
    expect(b.da('DB/Journal/2026-12-23.md')).toBe(true);
  });
});
