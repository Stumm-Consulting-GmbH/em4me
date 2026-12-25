// 4T-002949 (Story 4S-001088): Eine neue Datei mit Tabellen-Definition oder
// ein neuer Steckbrief verlangt das Recht «Definition ändern» auch auf den
// Wegen, die nicht über das Speichern laufen: Ablegen einer Anlage im Editor,
// «Neue Datei aus Vorlage…» und der Journal-Eintrag aus einer Vorlage. Das
// Kopieren im Bereichs-Panel prüft `area-kopieren.test.js`.
//
// Geprüft wird am echten Handler mit echter Rechte-Auflösung über einer Sicht
// von der Platte (`definitionsSchutzFuer`). max hat die Vorgabe-Rolle
// assistant ohne «Definition ändern» an Library, anna ist librarian (all),
// vera hat «Definition ändern» an allen Tabellen.
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { aufraeumen, bereich, definitionsSchutzFuer, tDe } from './eingriffs-schutz-helfer.js';

const require = createRequire(import.meta.url);
const { registerAttachmentsIpc } = require('../../src/main/ipc/attachments.js');
const { registerTemplatesIpc } = require('../../src/main/ipc/templates.js');
const { registerJournalIpc } = require('../../src/main/ipc/area-journals.js');

afterEach(aufraeumen);

// Eine Tabellen-Definition, die der Steckbrief des Bereichs kennt; der Name ist
// frei, damit die neue Datei keine bestehende Tabelle doppelt.
const NEUE_TABELLE = [
  '---',
  'db-table:',
  '  name: Archiv',
  '  fields:',
  '    - name: title',
  '      type: string',
  '---',
  '',
  '# Archiv',
  '',
].join('\n');
const STECKBRIEF_NEU = [
  '---',
  'db-database:',
  '  name: Zweite',
  '  roles:',
  '    librarian: all',
  '  defaultRole: librarian',
  '---',
  '',
].join('\n');

// Die drei Kanäle am echten Handler. `wurzel` null heißt: Fenster ohne Bereich;
// `ablageForm` ist die Einstellung der Anlagen (Vorgabe «neben dem Dokument»).
function kanaele(b, { wurzel = b.wurzel, karteiWeichen, ablageForm = 'neben', ...optionen } = {}) {
  const handlers = new Map();
  const handle = (k, fn) => handlers.set(k, fn);
  const definitionsSchutz = optionen.ohneSchutz ? undefined : definitionsSchutzFuer(b, optionen);
  const fenster = {
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    shell: {},
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => (wurzel ? { rootPath: wurzel, name: 'Bereich' } : null),
    tForWindow: (_w, k) => tDe(k),
    getStore: () => null,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    definitionsSchutz,
  };
  registerAttachmentsIpc(handle, {
    ...fenster,
    resolveAttachmentsConfig: async () => ({ form: ablageForm }),
    bereinigterQuellName: (name) => name,
    checkTarget: async () => null,
    karteiWeichen,
  });
  registerTemplatesIpc(handle, {
    ...fenster,
    MAX_EMBED_BYTES: 5 * 1024 * 1024,
    resolveTemplatesForWindow: async () => ({ sources: [] }),
  });
  registerJournalIpc(handle, {
    ...fenster,
    broadcast: () => {},
    readAreaJournalsConfig: async () => undefined,
    resolveHistoryFor: async () => ({ effective: false }),
  });
  const ev = { sender: { id: 1 } };
  return (kanal, ...args) => handlers.get(kanal)(ev, ...args);
}

// Eine Quell-Datei außerhalb des Bereichs, wie aus dem Explorer gezogen.
function quelle(b, name, text) {
  const abs = path.join(b.dir, 'Quelle', name);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text, 'utf8');
  return abs;
}

const ablegen = (ruf, b, params) =>
  ruf('attachment:store', { dokumentPfad: b.abs('DB/Notiz.md'), ...params });

describe('Ablegen einer Datei mit Tabellen-Definition im Editor (4T-002949, AK2)', () => {
  it('A1 max legt eine Tabellen-Datei aus dem Explorer ab: abgewiesen, keine Datei', async () => {
    const b = bereich();
    b.schreibe('DB/Notiz.md', '# Notiz\n');
    const ruf = kanaele(b);
    const q = quelle(b, 'Archiv.md', NEUE_TABELLE);
    const r = await ablegen(ruf, b, { quellPfad: q, name: 'Archiv.md' });
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(r.meldung).toContain('assistant');
    expect(r.meldung).toContain('Archiv');
    expect(b.da('DB/Archiv.md')).toBe(false);
    expect(r.verweis).toBeUndefined();
  });

  it('A2 max legt dieselbe Tabelle als Bytes ab: abgewiesen, keine Datei', async () => {
    const b = bereich();
    b.schreibe('DB/Notiz.md', '# Notiz\n');
    const ruf = kanaele(b);
    const r = await ablegen(ruf, b, {
      daten: new Uint8Array(Buffer.from(NEUE_TABELLE, 'utf8')),
      name: 'Archiv.md',
      endung: 'md',
    });
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(fs.readdirSync(b.abs('DB')).some((n) => /^Archiv/.test(n))).toBe(false);
  });

  it('A3 max legt einen Steckbrief ab: abgewiesen, die Meldung nennt die Rolle', async () => {
    const b = bereich();
    b.schreibe('DB/Notiz.md', '# Notiz\n');
    const ruf = kanaele(b);
    const steckbrief = fs.readFileSync(b.steckbrief, 'utf8');
    const q = quelle(b, 'Kopie Database.md', steckbrief);
    const r = await ablegen(ruf, b, { quellPfad: q, name: 'Kopie Database.md' });
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(r.meldung).toContain('assistant');
    expect(b.da('DB/Kopie Database.md')).toBe(false);
  });

  it('A4 Gegenproben: anna und vera legen ab; ohne Erweiterung frei; Bild und Dokument frei', async () => {
    for (const benutzer of ['anna', 'vera']) {
      const b = bereich();
      b.schreibe('DB/Notiz.md', '# Notiz\n');
      const ruf = kanaele(b, { benutzer });
      const q = quelle(b, 'Archiv.md', NEUE_TABELLE);
      expect(await ablegen(ruf, b, { quellPfad: q, name: 'Archiv.md' })).toMatchObject({
        ok: true,
      });
      expect(b.da('DB/Archiv.md')).toBe(true);
    }
    const b = bereich();
    b.schreibe('DB/Notiz.md', '# Notiz\n');
    const aus = kanaele(b, { aktiv: false });
    const q = quelle(b, 'Archiv.md', NEUE_TABELLE);
    expect(await ablegen(aus, b, { quellPfad: q, name: 'Archiv.md' })).toMatchObject({ ok: true });
    const ruf = kanaele(b);
    const bild = await ablegen(ruf, b, { daten: new Uint8Array([137, 80, 78, 71]), endung: 'png' });
    expect(bild).toMatchObject({ ok: true });
    const doc = quelle(b, 'Brief.md', '# Brief\n');
    expect(await ablegen(ruf, b, { quellPfad: doc, name: 'Brief.md' })).toMatchObject({ ok: true });
  });

  it('A5 Fenster ohne Bereich: ein gewöhnliches Dokument und ein Bild entstehen', async () => {
    const b = bereich({ mitDatenbank: false });
    const ruf = kanaele(b, { wurzel: null });
    const doc = quelle(b, 'Brief.md', '# Brief\n');
    const r = await ruf('attachment:store', {
      dokumentPfad: b.abs('Notiz.md'),
      quellPfad: doc,
      name: 'Brief.md',
    });
    expect(r).toMatchObject({ ok: true });
    expect(b.da('Brief.md')).toBe(true);
    const bild = await ruf('attachment:store', {
      dokumentPfad: b.abs('Notiz.md'),
      daten: new Uint8Array([137, 80, 78, 71]),
      endung: 'png',
    });
    expect(bild).toMatchObject({ ok: true });
  });

  // Befund 1 und 3 des Zweitblicks vom 2026-12-22: Wie verdrahtet, mit Umschlag
  // und einer Sicht, die den Index nur an seiner Wurzel findet. Die Anlage liegt
  // neben dem Dokument im Unterordner DB; geprüft wird an der Bereichs-Wurzel,
  // nicht am Ordner des Dokuments.
  it('A6 vera legt im Bereich eine Tabelle neben einem Dokument im Unterordner ab', async () => {
    const b = bereich();
    b.schreibe('DB/Notiz.md', '# Notiz\n');
    const ruf = kanaele(b, { benutzer: 'vera', offen: [b.wurzel] });
    const q = quelle(b, 'Archiv.md', NEUE_TABELLE);
    expect(await ablegen(ruf, b, { quellPfad: q, name: 'Archiv.md' })).toMatchObject({ ok: true });
    expect(b.da('DB/Archiv.md')).toBe(true);
    const max = kanaele(b, { offen: [b.wurzel] });
    const q2 = quelle(b, 'Archiv2.md', NEUE_TABELLE.replace('name: Archiv', 'name: Archiv2'));
    expect(await ablegen(max, b, { quellPfad: q2, name: 'Archiv2.md' })).toMatchObject({
      ok: false,
      error: 'databaseDefine',
    });
  });

  // Zweitblick Runde 2, Befund 1: Die Anlage liegt im Ordner je Dokument
  // («Notiz/»). Geprüft wird an der Wurzel des Ablage-Orts, dem Ordner des
  // Dokuments; eine Prüfung am Unterordner fände dort keinen Index.
  it('A7 Fenster ohne Bereich: Tabelle im Ordner je Dokument scheitert nicht am fehlenden Index', async () => {
    const b = bereich();
    const ruf = kanaele(b, { wurzel: null, ablageForm: 'dokument', benutzer: 'vera', offen: [] });
    const q = quelle(b, 'Archiv.md', NEUE_TABELLE);
    const r = await ruf('attachment:store', {
      dokumentPfad: b.abs('Notiz.md'),
      quellPfad: q,
      name: 'Archiv.md',
    });
    expect(r).toMatchObject({ ok: true });
    expect(b.da('Notiz/Archiv.md')).toBe(true);
  });

  // Zweitblick Runde 2, Befund 2: Ein Fenster mit Bereich hält ein Dokument
  // außerhalb davon. Dann gilt die Wurzel des Ablage-Orts, nicht die des Bereichs.
  it('A8 Dokument außerhalb des Fenster-Bereichs: geprüft an der Wurzel des Ablage-Orts', async () => {
    const b = bereich();
    const fremd = path.join(b.dir, 'Fremd');
    fs.mkdirSync(fremd, { recursive: true });
    fs.writeFileSync(path.join(fremd, 'Brief.md'), '# Brief\n', 'utf8');
    // Der Index des fremden Dokuments liegt an seinem Ordner.
    const ruf = kanaele(b, { ablageForm: 'dokument', benutzer: 'vera', offen: [], indexAn: fremd });
    const q = quelle(b, 'Archiv.md', NEUE_TABELLE);
    const r = await ruf('attachment:store', {
      dokumentPfad: path.join(fremd, 'Brief.md'),
      quellPfad: q,
      name: 'Archiv.md',
    });
    expect(r).toMatchObject({ ok: true });
    expect(fs.existsSync(path.join(fremd, 'Brief', 'Archiv.md'))).toBe(true);
  });
});

// Befund 2 des Zweitblicks vom 2026-12-22 (Lösungsansatz Schritt 4): Ein
// Datensatz im Ordner einer Kartei-Tabelle entsteht nicht ungeprüft. Die Weiche
// ist eine Attrappe mit dem Vertrag von `karteiTabelleIn`: Der Ordner «Kartei»
// gehört der Tabelle «Autoren», jeder andere keiner; die echte Erkennung prüft
// `db-kartei-weichen.test.js`.
describe('Ablegen eines Datensatzes in den Ordner einer Kartei-Tabelle (4T-002949)', () => {
  const DATENSATZ = ['---', 'db-record:', '  id: bert', 'name: Bert', '---', '', '# Bert', ''].join(
    '\n',
  );
  const weiche = (b) => ({
    karteiTabelleIn: async (ordner) =>
      path.resolve(ordner) === path.resolve(b.abs('Kartei')) ? b.abs('Kartei/Autoren.md') : null,
  });

  it('K1 ein Datensatz neben einer Karteikarte: abgewiesen, die Meldung nennt die Tabelle', async () => {
    const b = bereich();
    b.schreibe('Kartei/Notiz.md', '# Notiz\n');
    const ruf = kanaele(b, { benutzer: 'anna', karteiWeichen: weiche(b) });
    const q = quelle(b, 'Bert.md', DATENSATZ);
    const r = await ruf('attachment:store', {
      dokumentPfad: b.abs('Kartei/Notiz.md'),
      quellPfad: q,
      name: 'Bert.md',
    });
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(r.meldung).toContain('Autoren');
    expect(b.da('Kartei/Bert.md')).toBe(false);
    expect(r.verweis).toBeUndefined();
  });

  it('K2 Gegenproben: Datensatz außerhalb der Kartei, gewöhnliches Dokument in der Kartei', async () => {
    const b = bereich();
    b.schreibe('Kartei/Notiz.md', '# Notiz\n');
    const ruf = kanaele(b, { benutzer: 'anna', karteiWeichen: weiche(b) });
    const q = quelle(b, 'Bert.md', DATENSATZ);
    expect(await ablegen(ruf, b, { quellPfad: q, name: 'Bert.md' })).toMatchObject({ ok: true });
    expect(b.da('DB/Bert.md')).toBe(true);
    const doc = quelle(b, 'Brief.md', '# Brief\n');
    const r = await ruf('attachment:store', {
      dokumentPfad: b.abs('Kartei/Notiz.md'),
      quellPfad: doc,
      name: 'Brief.md',
    });
    expect(r).toMatchObject({ ok: true });
    expect(b.da('Kartei/Brief.md')).toBe(true);
  });

  // Zweitblick Runde 2, Befund 3: dieselbe Regel für eine aus Bytes abgelegte
  // Datei; eine Datei ohne Markdown-Endung ist nie eine Karteikarte.
  it('K3 Datensatz aus Bytes abgewiesen, gleicher Inhalt als Text-Datei abgelegt', async () => {
    const b = bereich();
    b.schreibe('Kartei/Notiz.md', '# Notiz\n');
    const ruf = kanaele(b, { benutzer: 'anna', karteiWeichen: weiche(b) });
    const daten = new Uint8Array(Buffer.from(DATENSATZ, 'utf8'));
    const r = await ruf('attachment:store', {
      dokumentPfad: b.abs('Kartei/Notiz.md'),
      daten,
      name: 'Bert.md',
    });
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(b.da('Kartei/Bert.md')).toBe(false);
    const txt = await ruf('attachment:store', {
      dokumentPfad: b.abs('Kartei/Notiz.md'),
      daten,
      name: 'Bert.txt',
    });
    expect(txt).toMatchObject({ ok: true });
    expect(b.da('Kartei/Bert.txt')).toBe(true);
  });
});

describe('«Neue Datei aus Vorlage…» mit Tabellen-Definition (4T-002949, AK3)', () => {
  const anlegen = (ruf, b, name, content) =>
    ruf('templates:createFile', { dirPath: b.abs('DB'), name, content });

  it('V1 max legt eine Tabellen-Datei und einen Steckbrief an: abgewiesen, keine Datei', async () => {
    const b = bereich();
    const ruf = kanaele(b);
    const r = await anlegen(ruf, b, 'Archiv.md', NEUE_TABELLE);
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(r.meldung).toContain('assistant');
    expect(r.meldung).toContain('Archiv');
    expect(b.da('DB/Archiv.md')).toBe(false);
    const s = await anlegen(ruf, b, 'Zweite Database.md', STECKBRIEF_NEU);
    expect(s).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(b.da('DB/Zweite Database.md')).toBe(false);
  });

  it('V2 Gegenproben: anna; Erweiterung aus; gewöhnliches Dokument; Fenster ohne Bereich', async () => {
    const b = bereich();
    expect(
      await anlegen(kanaele(b, { benutzer: 'anna' }), b, 'Archiv.md', NEUE_TABELLE),
    ).toMatchObject({ ok: true });
    expect(
      await anlegen(kanaele(b, { aktiv: false }), b, 'Archiv2.md', NEUE_TABELLE),
    ).toMatchObject({ ok: true });
    expect(await anlegen(kanaele(b), b, 'Brief.md', '# Brief\n')).toMatchObject({ ok: true });
    const ohne = bereich({ mitDatenbank: false });
    const r = await kanaele(ohne, { wurzel: null })('templates:createFile', {
      dirPath: ohne.wurzel,
      name: 'Brief.md',
      content: '# Brief\n',
    });
    expect(r).toMatchObject({ ok: true });
  });
});

describe('Journal-Eintrag aus einer Vorlage mit Tabellen-Definition (4T-002949, AK3)', () => {
  const eintrag = (ruf, relPath, content) => ruf('journals:createEntry', { relPath, content });

  it('J1 max legt einen Eintrag mit Tabellen-Definition an: abgewiesen, keine Datei', async () => {
    const b = bereich();
    const r = await eintrag(kanaele(b), 'DB/Journal/2026-12-22.md', NEUE_TABELLE);
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(r.meldung).toContain('assistant');
    expect(b.da('DB/Journal/2026-12-22.md')).toBe(false);
  });

  it('J2 Gegenproben: vera; gewöhnlicher Eintrag; vorhandener Eintrag öffnet nur', async () => {
    const b = bereich();
    expect(
      await eintrag(kanaele(b, { benutzer: 'vera' }), 'DB/J/a.md', NEUE_TABELLE),
    ).toMatchObject({ ok: true, existed: false });
    const ruf = kanaele(b);
    expect(await eintrag(ruf, 'DB/J/b.md', '# Tag\n')).toMatchObject({ ok: true, existed: false });
    // Der von vera angelegte Eintrag liegt schon: max öffnet ihn nur.
    expect(await eintrag(ruf, 'DB/J/a.md', NEUE_TABELLE)).toMatchObject({
      ok: true,
      existed: true,
    });
  });
});
