// 4T-002889 (Story 4S-001263): Gemeinsamer Bestand der Prüfdateien
// `eingriffs-schutz.test.js` und `eingriffs-schutz-wurzel.test.js`: ein Bereich
// in einem temporären Ordner mit echten Dateien, der Schutz mit echter
// Rechte-Auflösung über einer Sicht von der Platte und die echten Kanäle und
// Schritt-Module. Aus der ersten Datei herausgelöst, als sie ihr Zeilen-Budget
// überschritt.
import { expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { erzeugeEingriffsSchutz } = require('../../src/main/database/eingriffs-schutz.js');
const {
  erzeugeDefinitionsSchutz,
  mitBereichsWurzel,
} = require('../../src/main/database/definitions-schutz.js');
const { erzeugeRechteFuer } = require('../../src/main/database/record-regel-berechtigung.js');
const { rechteZumSchreiben } = require('../../src/main/database/table-catalog.js');
const { datenbankMarken } = require('../../src/shared/database/behaelter.js');
const { extractFrontmatter } = require('../../src/shared/markdown/frontmatter.js');
const { registerAreasIpc } = require('../../src/main/ipc/areas.js');
const { registerRenameIpc } = require('../../src/main/ipc/rename.js');
const {
  createWorkflowMaintenanceSteps,
} = require('../../src/main/workflows/workflow-maintenance-steps.js');
const { createWorkflowFileSteps } = require('../../src/main/workflows/workflow-file-steps.js');
const { createRenameCascade } = require('../../src/main/documents/rename-cascade.js');
const { createLinkUpdate } = require('../../src/main/documents/link-update.js');
const { createFileWatching } = require('../../src/main/documents/file-watching.js');
const { checkWorkflow } = require('../../src/shared/workflows/workflow-check.js');
const { readWorkflowDocument } = require('../../src/shared/workflows/workflow-document.js');
const subpages = require('../../src/shared/subpages.js');

// Die Texte der Oberfläche in Deutsch, aus den Fragmenten der Quelle.
const DE = {
  ...require('../../src/i18n/fragments/de/area.json'),
  ...require('../../src/i18n/fragments/de/database.json'),
  ...require('../../src/i18n/fragments/de/workflows.json'),
};
const tDe = (key) => DE[key] ?? key;

// --- Bestand -----------------------------------------------------------------
const TABELLE = [
  '---',
  'title: Library',
  'db-table:',
  '  name: Library',
  '  fields:',
  '    - name: title',
  '      type: string',
  '      label: Title',
  '  key: title',
  '---',
  '',
  '# Library',
  '',
].join('\n');
const LOANS = ['---', 'db-table:', '  name: Loans', '---', '', '# Loans', ''].join('\n');
// max: Vorgabe-Rolle assistant, «Definition ändern» nur an Loans; anna: alles;
// vera: Verwalter mit «Definition ändern» an allen Tabellen.
const STECKBRIEF = [
  '---',
  'db-database:',
  '  name: Library',
  '  roles:',
  '    librarian: all',
  '    assistant:',
  '      Library: [update]',
  '      Loans: [create, update, delete, define]',
  '    verwalter:',
  '      all: [define]',
  '  defaultRole: assistant',
  '  users:',
  '    anna: librarian',
  '    vera: verwalter',
  '---',
  '',
  '# Library Database',
  '',
].join('\n');

const tempOrdner = [];
// Entfernt die temporären Ordner der Fälle; jede Prüfdatei ruft es nach jedem Fall.
function aufraeumen() {
  while (tempOrdner.length) {
    const dir = tempOrdner.pop();
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
}

// Ein Bereich mit Datenbank im Ordner DB, einem Dokument und einem Unterordner.
function bereich({ mitDatenbank = true, kopie = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-eingriff-'));
  tempOrdner.push(dir);
  const wurzel = path.join(dir, 'Bereich');
  const schreibe = (rel, text) => {
    const abs = path.join(wurzel, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text, 'utf8');
    return abs;
  };
  schreibe('Notiz.md', '# Notiz\n');
  schreibe('Sub/Seite.md', '# Seite\n');
  const b = { dir, wurzel, schreibe, abs: (rel) => path.join(wurzel, ...rel.split('/')) };
  if (mitDatenbank) {
    b.library = schreibe('DB/Library.md', TABELLE);
    b.loans = schreibe('DB/Loans.md', LOANS);
    b.steckbrief = schreibe('DB/Library Database.md', STECKBRIEF);
    if (kopie !== null) b.kopie = schreibe('DB/Library Database Kopie.md', kopie);
  }
  b.da = (rel) => fs.existsSync(b.abs(rel));
  return b;
}

// Die Marken aller Markdown-Dateien unter der Wurzel, gelesen von der Platte.
function sichtVon(wurzel) {
  const karte = new Map();
  const offen = [wurzel];
  while (offen.length) {
    const aktuell = offen.pop();
    if (!fs.existsSync(aktuell)) continue;
    for (const e of fs.readdirSync(aktuell, { withFileTypes: true })) {
      const voll = path.join(aktuell, e.name);
      if (e.isDirectory()) offen.push(voll);
      else if (/\.md$/i.test(e.name)) {
        const kopf = extractFrontmatter(fs.readFileSync(voll, 'utf8'));
        const marken = kopf.parseError ? [] : datenbankMarken(kopf.data);
        if (marken.length) karte.set(voll, marken);
      }
    }
  }
  return { dbKindsPerFile: karte };
}

// Der Schutz wie in der Verdrahtung, mit fester Anmeldung und frischer Sicht.
function schutzFuer(b, { benutzer = 'max', aktiv = true, status = 'ready', zaehler } = {}) {
  return erzeugeEingriffsSchutz({
    tabellenSicht: () =>
      status === 'ready' ? { status, sicht: sichtVon(b.wurzel) } : { status, sicht: null },
    rechteDerSicht: (sicht, { zusatzNamen = [] } = {}) => {
      if (zaehler) zaehler.n += 1;
      return rechteZumSchreiben({
        sicht,
        fsp: fs.promises,
        zusatzNamen,
        herkunft: () => ({ benutzer, rechner: 'pc' }),
      });
    },
    erweiterungAktiv: () => aktiv,
  });
}

// 4T-002949: Der Schutz der Definition wie in der Verdrahtung (`app/wiring.js`),
// mit fester Anmeldung und einer Sicht, die bei jeder Frage frisch von der
// Platte liest. Aus `workflow-neue-definition.test.js` herausgelöst, seit auch
// Kopieren, Ablegen, Vorlage und Journal ihn fragen.
//
// Befund 1 des Zweitblicks vom 2026-12-22: Mit `offen` (Liste der offenen
// Bereiche) arbeitet der Schutz wie verdrahtet, also mit dem Umschlag
// `mitBereichsWurzel`, und die Sicht findet einen Index nur an der Wurzel, die
// `datenbankSicht` (index/datenbank-bestand.js) für Datei und Wurzel bestimmte:
// die mitgegebene Wurzel, wenn sie die Datei enthält, sonst den Ordner der
// Datei (`resolveRootInfo`). Der Index liegt an `indexAn`, Vorgabe die
// Bereichs-Wurzel. Ohne `offen` beantwortet die Sicht jede Frage mit der
// Bereichs-Wurzel, wie bisher.
function definitionsSchutzFuer(
  b,
  { benutzer = 'max', aktiv = true, status = 'ready', offen = null, indexAn = b.wurzel } = {},
) {
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: () => ({ status: 'ready', sicht: sichtVon(b.wurzel) }),
    fsp: fs.promises,
    herkunft: () => ({ benutzer, rechner: 'pc' }),
  });
  const gleich = (a, c) => path.resolve(a).toLowerCase() === path.resolve(c).toLowerCase();
  const enthaelt = (wurzel, pfad) => {
    const rel = path.relative(path.resolve(wurzel), path.resolve(pfad));
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  };
  const wieIndex = (pfad, wurzel) => {
    const root = wurzel && enthaelt(wurzel, pfad) ? wurzel : path.dirname(pfad);
    return gleich(root, indexAn)
      ? { status, meta: { wurzel: indexAn } }
      : { status: 'unavailable' };
  };
  const schutz = erzeugeDefinitionsSchutz({
    tabellenSicht: offen === null ? () => ({ status, meta: { wurzel: b.wurzel } }) : wieIndex,
    rechteFuer,
    erweiterungAktiv: () => aktiv,
  });
  return offen === null ? schutz : mitBereichsWurzel(schutz, () => offen);
}

// Papierkorb-Attrappe: schreibt mit und entfernt.
function papierkorb() {
  const weg = [];
  const trashItem = async (p) => {
    weg.push(p);
    fs.rmSync(p, { recursive: true, force: true });
  };
  return { weg, trashItem };
}

// Die Kanäle des Bereichs-Panels am echten Handler.
function panel(b, schutz, { karteiWeichen } = {}) {
  const korb = papierkorb();
  const handler = new Map();
  registerAreasIpc((k, fn) => handler.set(k, fn), {
    dialog: {},
    shell: { trashItem: korb.trashItem },
    senderWindow: () => ({}),
    areaOfWindow: () => ({ rootPath: b.wurzel, name: path.basename(b.wurzel) }),
    tForWindow: (_w, key) => tDe(key),
    appRegistry: {},
    openAreaPath: (p) => ({ ok: true, rootPath: p }),
    closeAreaApp: async () => ({ ok: true }),
    isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
    getStore: () => null,
    workspacesState: [],
    setWorkspacesState: () => {},
    workspacesChanged: () => {},
    resolveAreaStartPage: async () => null,
    writeAreaStartPage: async () => ({ ok: true }),
    startPageRelative: () => null,
    eingriffsSchutz: schutz,
    karteiWeichen,
  });
  return { handler, weg: korb.weg };
}

// Der Kanal des Umbenennens am echten Handler mit echter Bewegung.
function umbenennenKanal(b, schutz) {
  const handler = new Map();
  registerRenameIpc((k, fn) => handler.set(k, fn), {
    senderWindow: () => ({}),
    subpages,
    isMarkdownPath: (p) => /\.(md|markdown|mdown|mkd)$/i.test(p),
    renameSingleFile: async (von, nach) => {
      fs.renameSync(von, nach);
      return { ok: true };
    },
    sendBookStateForDirs: async () => {},
    renamesFromPairs: (paare) => paare,
    applyLinkUpdatesForRename: async () => ({ updated: [], failed: [] }),
    computeLinkUpdatePreview: async () => [],
    broadcast: () => {},
    areaOfWindow: () => ({ rootPath: b.wurzel }),
    tForWindow: (_w, key) => tDe(key),
    eingriffsSchutz: schutz,
  });
  return (abs, neu) => handler.get('file:rename')({}, { oldPath: abs, newBasename: neu });
}

// Die Workflow-Schritte des Hauptprozesses (Datei- und Pflege-Befehle).
// 4T-003054: `definitionsSchutz` ist der Schutz der Definition für `create` und
// `copy` (`database/definitions-schutz.js`); ohne ihn prüfen sie nichts.
function workflow(b, schutz, { definitionsSchutz } = {}) {
  const korb = papierkorb();
  const root = b.wurzel;
  const isMarkdownPath = (p) => /\.(md|markdown|mdown|mkd)$/i.test(p);
  const { moveWatchEntry } = createFileWatching({ windows: () => new Map() });
  const lu = createLinkUpdate({
    areaOfWindow: () => ({ rootPath: root }),
    isMarkdownPath,
    resolveHistoryFor: async () => ({ effective: false }),
    readPreviousTextFor: async () => null,
    recordMddOnSave: async () => {},
    moveWatchEntry,
    mddKeyOf: (p) => p.toLowerCase(),
    mddOpenPackets: new Map(),
    mddSuspendedPaths: new Set(),
    getStore: () => null,
    applyMenuToAllWindows: () => {},
    broadcast: () => {},
    books: { followChapterFileMove: async () => ({ ok: true, changed: false }) },
    followAreaStartPage: async () => {},
  });
  const deps = {
    subpages,
    isMarkdownPath,
    renameSingleFile: lu.renameSingleFile,
    sendBookStateForDirs: async () => {},
    renamesFromPairs: lu.renamesFromPairs,
    applyLinkUpdatesForRename: lu.applyLinkUpdatesForRename,
    broadcast: () => {},
  };
  const datei = createWorkflowFileSteps({
    ...deps,
    cascade: createRenameCascade(deps),
    eingriffsSchutz: schutz,
    definitionsSchutz,
  });
  const backlinks = { bufferTextFor: () => null, bufferOwnerFor: () => null };
  const pflege = createWorkflowMaintenanceSteps({
    backlinks,
    trashItem: korb.trashItem,
    eingriffsSchutz: schutz,
  });
  const ctx = {
    root,
    owner: {},
    event: {},
    workflowAbs: path.join(root, 'Workflows', 'Ablauf.md'),
    backlinks,
  };
  const lauf = (keyword, args, extra = {}) => {
    const step = { line: 5, blockLine: 1, keyword, args, source: null, position: null, ...extra };
    return keyword === 'delete'
      ? pflege.runMaintenanceStep(ctx, step)
      : datei.runFileStep(ctx, step);
  };
  return { lauf, weg: korb.weg };
}

const FENCE = '```';
const pruefe = (zeile) =>
  checkWorkflow(
    readWorkflowDocument(`---\nworkflow: true\n---\n${FENCE}workflow\n${zeile}\n${FENCE}\n`),
  );
const ABWEISUNG = expect.objectContaining({ ok: false, error: 'databaseDefine' });

export {
  ABWEISUNG,
  DE,
  FENCE,
  LOANS,
  STECKBRIEF,
  TABELLE,
  aufraeumen,
  bereich,
  definitionsSchutzFuer,
  panel,
  papierkorb,
  pruefe,
  schutzFuer,
  sichtVon,
  tDe,
  umbenennenKanal,
  workflow,
};
