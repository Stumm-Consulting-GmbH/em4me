// 4T-002889 (Story 4S-001263): Löschen, Verschieben und Umbenennen einer
// Tabellen-Datei oder eines Steckbriefs verlangen das Recht «Definition ändern»;
// die Wurzel des Bereichs nehmen `rename` und `delete` eines Workflows nur mit
// dem Zusatz `allow-root`.
//
// Je Zeile der Prüf-Tafel des Vorgangs ein Fall, Kennung T1 bis T19 im Namen.
// Geprüft wird an der realen Konstellation: ein Bereich in einem temporären
// Ordner mit echten Dateien, die echte Rechte-Auflösung der Schnittstelle
// (`rechteZumSchreiben`) über einer Sicht, die aus den Dateien auf der Platte
// gebildet wird, und die echten Handler und Schritt-Module. Ersetzt sind nur der
// Papierkorb des Betriebssystems (schreibt mit und entfernt) und die Anmeldung
// (`herkunft`). Der Lösch-Weg des Panels (T4) läuft mit dem echten Modul der
// Oberfläche; Reiter, Statusleiste und Rückfrage sind dort Attrappen, die
// Antworten des Hauptprozesses kommen aus den echten Handlern.
//
// Der gemeinsame Bestand steht in `eingriffs-schutz-helfer.js`, die Fälle zur
// Wurzel des Bereichs (T17 und T19) und zu den Texten in
// `eingriffs-schutz-wurzel.test.js`; die Datei wurde am Zeilen-Budget geschnitten.
//
// Der Teil der Oberfläche von T17b und T17c (Rückfrage mit dem Bereichs-Namen,
// «Nein», Stand des Laufs am neuen Ort) steht in
// `test/unit/renderer/workflow-start-wurzel.test.js` (Review Runde 1, Nr. 2).
// Nicht automatisiert: das Offenbleiben eines Reiters beim Workflow-Befehl
// `delete` (T6, Teil Oberfläche); es gehört auf die manuelle Ebene.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  ABWEISUNG,
  DE,
  STECKBRIEF,
  TABELLE,
  aufraeumen,
  bereich,
  panel,
  schutzFuer,
  sichtVon,
  tDe,
  umbenennenKanal,
  workflow,
} from './eingriffs-schutz-helfer.js';

const require = createRequire(import.meta.url);
const { EINGRIFF_CODES } = require('../../src/main/database/eingriffs-schutz.js');
const { erzeugeDefinitionsSchutz } = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');
const { registerBooksIpc } = require('../../src/main/ipc/books.js');
const subpages = require('../../src/shared/subpages.js');

// --- Oberfläche (nur für T4): Attrappen um das echte Modul file-trash.js ------
const hinweise = [];
const ablauf = [];
const zustand = { panes: [{ tabs: [] }] };
const kanal = { handler: null };

vi.mock('../../src/renderer/i18n.js', () => ({
  t: (key) => tDe(key),
  currentDictionary: () => DE,
}));
vi.mock('../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts = {}) =>
    hinweise.push({ key, text: opts.text, error: !!opts.error }),
}));
vi.mock('../../src/renderer/modules/app/api.js', () => ({
  api: {
    areaConfirmTrashFile: async () => true,
    areaIstKarteikarte: async () => false,
    areaEingriffPruefen: async (pfad) => kanal.handler.get('area:eingriffPruefen')({}, pfad),
    areaTrashFile: async (pfad) => {
      ablauf.push('loeschen');
      return kanal.handler.get('area:trashFile')({}, pfad);
    },
  },
}));
vi.mock('../../src/renderer/modules/views/file-actions.js', () => ({
  sichereOffeneReiter: async () => {
    ablauf.push('sichern');
    return true;
  },
}));
vi.mock('../../src/renderer/modules/app/app-state.js', () => ({
  get state() {
    return zustand;
  },
  withDialog: (fn) => fn(),
}));
vi.mock('../../src/renderer/modules/tabs/tabs.js', () => ({
  bestaetigeAufgabeDesInhalts: async () => true,
  closeTab: async (p, i) => {
    ablauf.push('schliessen');
    zustand.panes[p].tabs.splice(i, 1);
    return true;
  },
}));
// 4T-003018: file-trash.js bindet seither das Lösen eines Reiters von der
// gelöschten Karteikarte ein; Gegenstand ist es hier nicht.
vi.mock('../../src/renderer/modules/tabs/tab-ersetzen.js', () => ({
  loeseReiterVonGeloeschterDatei: () => false,
}));
const { trashFileAtPath } = await import('../../src/renderer/modules/views/file-trash.js');

afterEach(aufraeumen);
beforeEach(() => {
  hinweise.length = 0;
  ablauf.length = 0;
  zustand.panes = [{ tabs: [] }];
});

// --- Bereichs-Panel ------------------------------------------------------------
describe('Papierkorb im Bereichs-Panel (4T-002889)', () => {
  it('T1: weist die Tabellen-Datei ohne «Definition ändern» ab, Datei unverändert, mit Meldung', async () => {
    const b = bereich();
    const { handler, weg } = panel(b, schutzFuer(b));
    const r = await handler.get('area:trashFile')({}, b.library);
    expect(r).toEqual(ABWEISUNG);
    expect(r.meldung).toBe(
      'Die Rolle «assistant» hat in der Tabelle «Library» keine Erlaubnis für «Definition ändern»; die Tabellen-Datei bleibt unverändert an ihrem Ort.',
    );
    expect(weg).toEqual([]);
    expect(fs.readFileSync(b.library, 'utf8')).toBe(TABELLE);
  });

  it('T2: weist den Steckbrief ab, wenn das Recht an einer Tabelle fehlt', async () => {
    const b = bereich();
    const { handler, weg } = panel(b, schutzFuer(b));
    const r = await handler.get('area:trashFile')({}, b.steckbrief);
    expect(r).toEqual(ABWEISUNG);
    expect(r.eingriff).toMatchObject({ art: 'steckbrief', tabelle: 'Library', rolle: 'assistant' });
    expect(r.meldung).toContain('der Steckbrief verlangt sie an allen Tabellen');
    expect(weg).toEqual([]);
    expect(b.da('DB/Library Database.md')).toBe(true);
  });

  it('T3: löscht mit dem Recht wie bisher, samt Begleit-Datei', async () => {
    const b = bereich();
    // Die Begleit-Datei des Panels ist die Beleg-Datei (4T-001800).
    const begleit = b.schreibe('DB/Library.mddl', '## Belege\n');
    const { handler, weg } = panel(b, schutzFuer(b, { benutzer: 'anna' }));
    expect((await handler.get('area:trashFile')({}, b.library)).ok).toBe(true);
    expect(weg).toEqual([b.library, begleit]);
    expect((await handler.get('area:trashFile')({}, b.steckbrief)).ok).toBe(true);
    expect(weg).toContain(b.steckbrief);
  });

  it('T4: weist ab, bevor ein offener Reiter mit ungesicherter Änderung geschlossen wird', async () => {
    const b = bereich();
    const { handler, weg } = panel(b, schutzFuer(b));
    kanal.handler = handler;
    const reiter = { path: b.library, dirty: true, content: 'ungesichert' };
    zustand.panes = [{ tabs: [reiter] }];

    await trashFileAtPath(b.library, 'Library.md');

    expect(ablauf).toEqual([]);
    expect(zustand.panes[0].tabs).toEqual([reiter]);
    expect(weg).toEqual([]);
    expect(fs.readFileSync(b.library, 'utf8')).toBe(TABELLE);
    expect(hinweise).toHaveLength(1);
    expect(hinweise[0]).toMatchObject({ key: 'areaPanel.deleteRefused', error: true });
    expect(hinweise[0].text).toContain('«Definition ändern»');
  });

  it('T11: eine Karteikarte geht weiter über die Datenbank, ohne diese Prüfung', async () => {
    const b = bereich();
    const karte = b.schreibe('DB/Library/Solaris.md', '# Solaris\n');
    const zaehler = { n: 0 };
    const aufrufe = [];
    const karteiWeichen = {
      karteikarteVon: async (p) => (p === karte ? { pfad: p } : null),
      loescheKarteikarte: async (k) => {
        aufrufe.push(k.pfad);
        return { ok: true, path: k.pfad };
      },
    };
    const { handler, weg } = panel(b, schutzFuer(b, { zaehler }), { karteiWeichen });
    expect(await handler.get('area:trashFile')({}, karte)).toEqual({ ok: true, path: karte });
    expect(aufrufe).toEqual([karte]);
    expect(weg).toEqual([]);
    expect(zaehler.n).toBe(0);
  });

  it('T12: ein gewöhnliches Dokument geht ohne Rechte-Abfrage in den Papierkorb', async () => {
    const b = bereich();
    const zaehler = { n: 0 };
    const { handler, weg } = panel(b, schutzFuer(b, { zaehler }));
    expect((await handler.get('area:trashFile')({}, b.abs('Notiz.md'))).ok).toBe(true);
    expect(weg).toEqual([b.abs('Notiz.md')]);
    expect(zaehler.n).toBe(0);
  });

  it('T16: ohne die Erweiterung «Datenbank» prüft nichts, wie bisher', async () => {
    const b = bereich();
    const zaehler = { n: 0 };
    const { handler, weg } = panel(b, schutzFuer(b, { aktiv: false, zaehler }));
    expect((await handler.get('area:trashFile')({}, b.library)).ok).toBe(true);
    expect(weg).toEqual([b.library]);
    expect(zaehler.n).toBe(0);
  });

  it('weist ab, wenn sich die Rechte nicht bestimmen lassen (fail closed)', async () => {
    const b = bereich();
    const { handler, weg } = panel(b, schutzFuer(b, { status: 'indexing' }));
    const r = await handler.get('area:trashFile')({}, b.library);
    expect(r).toEqual(ABWEISUNG);
    expect(r.eingriff.code).toBe('defineRechteNichtBestimmbar');
    expect(r.meldung).toContain('ließen sich nicht feststellen');
    expect(weg).toEqual([]);
  });
});

// --- Mehrere Steckbriefe -------------------------------------------------------
describe('Mehrere Steckbriefe: Schnittmenge (4T-002889)', () => {
  it('T13: Verwalter mit dem Recht in beiden räumt die Kopie weg; danach ein Steckbrief, der wieder gilt', async () => {
    const b = bereich({ kopie: STECKBRIEF });
    const schutz = schutzFuer(b, { benutzer: 'vera' });
    const { handler, weg } = panel(b, schutz);
    expect((await handler.get('area:trashFile')({}, b.kopie)).ok).toBe(true);
    expect(weg).toEqual([b.kopie]);
    // Die nächste Prüfung liest die Sicht frisch: genau ein Steckbrief, und
    // seine Rollen gelten (max weiterhin ohne Recht an Library, vera mit).
    const steckbriefe = [...sichtVon(b.wurzel).dbKindsPerFile].filter(([, m]) =>
      m.includes('database'),
    );
    expect(steckbriefe.map(([p]) => p)).toEqual([b.steckbrief]);
    expect((await schutz.pruefeDatei({ pfad: b.library })).abgewiesen).toBe(false);
    const max = await schutzFuer(b).pruefeDatei({ pfad: b.library });
    expect(max).toMatchObject({ abgewiesen: true, restfall: false });
  });

  it('T14: Rolle ohne Recht im Original, mit vollem Recht in der Kopie: abgewiesen an beiden', async () => {
    const kopie = STECKBRIEF.replace(
      '    assistant:\n      Library: [update]\n      Loans: [create, update, delete, define]\n',
      '    assistant: all\n',
    );
    expect(kopie).not.toBe(STECKBRIEF);
    const b = bereich({ kopie });
    const { handler, weg } = panel(b, schutzFuer(b));
    for (const ziel of [b.steckbrief, b.kopie]) {
      const r = await handler.get('area:trashFile')({}, ziel);
      expect(r, ziel).toEqual(ABWEISUNG);
    }
    expect(weg).toEqual([]);
  });

  it('T15: Restfall: die Kopie nimmt auch dem Verwalter das Recht; Meldung nennt den Weg außerhalb', async () => {
    const kopie = STECKBRIEF.replace('      all: [define]\n', '      all: [update]\n');
    expect(kopie).not.toBe(STECKBRIEF);
    const b = bereich({ kopie });
    const { handler, weg } = panel(b, schutzFuer(b, { benutzer: 'vera' }));
    const r = await handler.get('area:trashFile')({}, b.kopie);
    expect(r).toEqual(ABWEISUNG);
    expect(r.eingriff).toMatchObject({ restfall: true, rolle: 'verwalter' });
    expect(r.meldung).toContain('außerhalb des Programms');
    expect(weg).toEqual([]);
    const w = workflow(b, schutzFuer(b, { benutzer: 'vera' }));
    expect((await w.lauf('delete', ['DB/Library Database Kopie.md'])).code).toBe(
      'dbDefineMissingCopy',
    );
  });
});

// --- Umbenennen und Buch -------------------------------------------------------
describe('Umbenennen im Programm und Kapitel-Datei im Buch (4T-002889)', () => {
  it('T5: weist das Umbenennen von Tabellen-Datei und Steckbrief ohne Recht ab', async () => {
    const b = bereich();
    const benenne = umbenennenKanal(b, schutzFuer(b));
    expect(await benenne(b.library, 'Bibliothek')).toEqual(ABWEISUNG);
    expect(await benenne(b.steckbrief, 'Bibliothek Datenbank')).toEqual(ABWEISUNG);
    expect(b.da('DB/Library.md')).toBe(true);
    expect(b.da('DB/Library Database.md')).toBe(true);
    expect(b.da('DB/Bibliothek.md')).toBe(false);
  });

  it('T9: weist das Verschieben einer Kapitel-Datei mit Tabelle ohne Recht ab', async () => {
    const b = bereich();
    b.schreibe('Buch.md', '# Buch\n');
    fs.writeFileSync(
      path.join(b.wurzel, 'Book_Settings.mdda'),
      '{"schemaVersion":1,"book":{"file":"Buch.md"}}',
      'utf8',
    );
    const handler = new Map();
    const bewegt = [];
    registerBooksIpc((k, fn) => handler.set(k, fn), {
      dialog: {},
      senderWindow: () => ({}),
      // Wie die gemeinsamen Kanal-Angaben der Anwendung (main.js), seit 4T-003230.
      isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
      tForWindow: (_w, key) => tDe(key),
      broadcast: () => {},
      appIdOfWindow: () => 1,
      activeBooks: new Map([[1, b.wurzel]]),
      bookPayloadFor: async () => null,
      sendBookState: async () => {},
      renameSingleFile: async (von, nach) => {
        bewegt.push([von, nach]);
        fs.renameSync(von, nach);
        return { ok: true };
      },
      renamesFromPairs: (p) => p,
      applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
      areaOfWindow: () => ({ rootPath: b.wurzel }),
      eingriffsSchutz: schutzFuer(b),
    });
    const r = await handler.get('books:moveChapterFileTo')(
      {},
      { relPath: 'DB/Library.md', targetDir: b.wurzel },
    );
    expect(r).toEqual(ABWEISUNG);
    expect(bewegt).toEqual([]);
    expect(b.da('DB/Library.md')).toBe(true);
    // Gegenprobe: ein gewöhnliches Kapitel bewegt sich.
    const ok = await handler.get('books:moveChapterFileTo')(
      {},
      { relPath: 'Sub/Seite.md', targetDir: b.wurzel },
    );
    expect(ok.ok).toBe(true);
  });

  it('T10: das Entfernen des Steckbrief-Vermerks im Editor weist der bestehende Schutz ab', async () => {
    const b = bereich();
    const rechteFuer = erzeugeRechteFuer({
      tabellenSicht: () => ({ status: 'ready', sicht: sichtVon(b.wurzel) }),
      fsp: fs.promises,
      herkunft: () => ({ benutzer: 'max', rechner: 'pc' }),
    });
    const schutz = erzeugeDefinitionsSchutz({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: b.wurzel } }),
      rechteFuer,
      erweiterungAktiv: () => true,
    });
    const ohneVermerk = '---\ntitle: Library Database\n---\n\n# Library Database\n';
    const urteil = await schutz({
      pfad: b.steckbrief,
      alterText: STECKBRIEF,
      neuerText: ohneVermerk,
    });
    expect(urteil.abgewiesen).toBe(true);
  });

  it('T12: ein gewöhnliches Dokument wird umbenannt wie bisher', async () => {
    const b = bereich();
    const zaehler = { n: 0 };
    const benenne = umbenennenKanal(b, schutzFuer(b, { zaehler }));
    expect((await benenne(b.abs('Notiz.md'), 'Notiz 2')).ok).toBe(true);
    expect(b.da('Notiz 2.md')).toBe(true);
    expect(zaehler.n).toBe(0);
  });
});

// --- Workflow-Befehle ----------------------------------------------------------
describe('Workflow-Befehle delete, move und rename (4T-002889)', () => {
  it('T6: delete auf Tabellen-Datei und Steckbrief ohne Recht scheitert mit Meldung, die Vorab-Frage meldet denselben Code', async () => {
    const b = bereich();
    const w = workflow(b, schutzFuer(b));
    const tab = await w.lauf('delete', ['DB/Library.md']);
    expect(tab).toMatchObject({ ok: false, code: 'dbDefineMissing' });
    expect(tab.detail).toEqual({ table: 'Library', role: 'assistant' });
    const db = await w.lauf('delete', ['DB/Library Database.md']);
    expect(db).toMatchObject({ ok: false, code: 'dbDefineMissingDatabase' });
    expect(w.weg).toEqual([]);
    // Die Vorab-Frage des Workflow-Fensters vor dem Schließen der Reiter.
    const { handler } = panel(b, schutzFuer(b));
    const vorab = await handler.get('area:eingriffPruefen')({}, b.library);
    expect(vorab.fehlschlag).toEqual({
      code: 'dbDefineMissing',
      detail: { table: 'Library', role: 'assistant' },
    });
    for (const code of EINGRIFF_CODES) expect(DE[`workflow.fehlschlag.${code}`], code).toBeTruthy();
  });

  it('T6a: delete auf einen Ordner mit Tabelle ohne Recht scheitert, Ordner samt Inhalt unverändert', async () => {
    const b = bereich();
    const w = workflow(b, schutzFuer(b));
    const r = await w.lauf('delete', ['DB']);
    expect(r.ok).toBe(false);
    expect(EINGRIFF_CODES).toContain(r.code);
    expect(w.weg).toEqual([]);
    expect(fs.readdirSync(b.abs('DB')).sort()).toEqual([
      'Library Database.md',
      'Library.md',
      'Loans.md',
    ]);
    // Auch die Vorab-Frage weist den Ordner ganz ab.
    const { handler } = panel(b, schutzFuer(b));
    expect((await handler.get('area:eingriffPruefen')({}, b.abs('DB'))).ok).toBe(false);
  });

  it('T7: move aus dem Datenbank-Ordner ohne Recht scheitert', async () => {
    const b = bereich();
    const w = workflow(b, schutzFuer(b));
    expect(await w.lauf('move', ['DB/Library.md', 'Archiv'])).toMatchObject({
      ok: false,
      code: 'dbDefineMissing',
    });
    expect(b.da('DB/Library.md')).toBe(true);
    expect(b.da('Archiv/Library.md')).toBe(false);
  });

  it('T8: rename mit und ohne Endungswechsel ohne Recht scheitert', async () => {
    const b = bereich();
    const w = workflow(b, schutzFuer(b));
    for (const neu of ['Bibliothek.md', 'Bibliothek.txt']) {
      expect(await w.lauf('rename', ['DB/Library.md', neu]), neu).toMatchObject({
        ok: false,
        code: 'dbDefineMissing',
      });
    }
    expect(b.da('DB/Library.md')).toBe(true);
  });

  it('T8a: rename und move einer Seite, deren Unterseite der Steckbrief ist, scheitern ohne Recht wie von Hand', async () => {
    // Review Runde 1, Nr. 1: Die Kaskade nimmt die Unterseiten mit; liegt der
    // Steckbrief als Unterseite von `DB/Übersicht.md`, wandert er mit.
    const b = bereich();
    fs.rmSync(b.steckbrief);
    const unterseite = `DB/${subpages.childPrefix('Übersicht')}Library Database.md`;
    b.schreibe(unterseite, STECKBRIEF);
    b.schreibe('DB/Übersicht.md', '# Übersicht\n');
    const w = workflow(b, schutzFuer(b));
    expect(await w.lauf('rename', ['DB/Übersicht.md', 'Start.md'])).toMatchObject({
      ok: false,
      code: 'dbDefineMissingDatabase',
    });
    expect(await w.lauf('move', ['DB/Übersicht.md', 'Archiv'])).toMatchObject({
      ok: false,
      code: 'dbDefineMissingDatabase',
    });
    expect(b.da('DB/Übersicht.md')).toBe(true);
    expect(b.da(unterseite)).toBe(true);
    expect(b.da('Archiv')).toBe(false);
    // Der Kanal des Umbenennens von Hand urteilt gleich.
    const vonHand = await umbenennenKanal(b, schutzFuer(b))(b.abs('DB/Übersicht.md'), 'Start.md');
    expect(vonHand).toMatchObject(ABWEISUNG);
    expect(b.da(unterseite)).toBe(true);
  });

  it('T12: ein gewöhnliches Dokument löscht, verschiebt und benennt der Workflow wie bisher', async () => {
    const b = bereich();
    const zaehler = { n: 0 };
    const w = workflow(b, schutzFuer(b, { zaehler }));
    expect((await w.lauf('rename', ['Notiz.md', 'N2.md'])).ok).toBe(true);
    expect((await w.lauf('move', ['N2.md', 'Archiv'])).ok).toBe(true);
    expect((await w.lauf('delete', ['Archiv/N2.md'])).ok).toBe(true);
    expect(w.weg).toEqual([b.abs('Archiv/N2.md')]);
    expect(zaehler.n).toBe(0);
  });

  it('T18: move und rename eines Ordners unterhalb der Wurzel gelingen wie bisher, Tabelle und Inhalt ziehen gemeinsam um', async () => {
    const b = bereich();
    b.schreibe('DB/Library/Solaris.md', '# Solaris\n');
    const w = workflow(b, schutzFuer(b));
    expect((await w.lauf('move', ['DB', 'Archiv'])).ok).toBe(true);
    expect(b.da('Archiv/DB/Library.md')).toBe(true);
    expect(b.da('Archiv/DB/Library/Solaris.md')).toBe(true);
    expect((await w.lauf('rename', ['Archiv/DB', 'Daten'])).ok).toBe(true);
    expect(b.da('Archiv/Daten/Library.md')).toBe(true);
    expect(b.da('Archiv/Daten/Library/Solaris.md')).toBe(true);
  });
});
