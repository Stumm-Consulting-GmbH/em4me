// @vitest-environment jsdom
// 4T-002935 (Bündel 3E-000454, Story 4S-001269): Wächter-Tafel der Ziel-Suche.
//
// Sechs Wege suchen das Ziel eines Verweises. Diese Tafel hält je Schreibweise
// fest, was jeder Weg heute urteilt, und zwar am Eingang des Wegs selbst:
//
//   A Anstreichung im Editor   existingWikiTargets (Hauptprozess)
//   B Verweis-Netz             buildLinkGraph (Hauptprozess)
//   C Einbettung               Kanal embed:read (Hauptprozess)
//   D Klick in der Lese-Ansicht activateLink (Anzeige)
//   E Panel «Ausgehende Verweise» extractOutgoingLinks + openOutgoingTarget
//   F Anker umbenennen         ankerUmbenennenStellen (gemeinsam)
//
// Gebaut wird ein echter Bereichs-Index auf einem Temp-Ordner. Die Anzeige-Wege
// laufen in jsdom; ihre Brücke zum Hauptprozess (window.api) ruft dieselben
// Funktionen, die die Kanäle in main.js rufen. Ersetzt sind allein die
// Wirkungen am Bildschirm: Öffnen im Reiter, Auswahl-Dialog, Statuszeile und
// das Öffnen einer Anlage werden protokolliert statt ausgeführt.
//
// Jede Zeile trägt das Soll. Eine Zeile mit `heute` ist eine bekannte
// Abweichung (Gruppen 1 bis 7 der Bestands-Tafel in 4T-002896): Sie prüft das
// heutige Ergebnis und kippt mit ihrer Behebung auf das Soll. Die Gruppen 10
// bis 12 sind gewollt und tragen kein `heute`.
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import './api-stub.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

// Hauptprozess-Module über require, damit Index, Speicher und Kanal-Gruppe
// dieselbe Modul-Instanz teilen (Muster verweise-ohne-ziel.test.js).
const require_ = createRequire(import.meta.url);
const backlinks = require_('../../../src/main/backlinks.js');
const { indexes, rootForActiveFile } = require_('../../../src/main/index/store.js');
const { buildLinkGraph } = require_('../../../src/main/index/link-graph.js');
const subpages = require_('../../../src/shared/subpages.js');
const embedInhalt = require_('../../../src/main/documents/embed-content.js');
const { registerEmbedsIpc } = require_('../../../src/main/ipc/embeds.js');

const protokoll = [];
let wurzel = null;

// Pfad relativ zum Bereich, mit '/' — so lesen sich die Erwartungen.
function rel(p) {
  return path.relative(wurzel, p).split(path.sep).join('/');
}

vi.mock('../../../src/renderer/modules/tabs/tabs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  openInPane: async (paneIdx, pfade) => {
    protokoll.push(`reiter ${rel(pfade[0])}`);
    return paneIdx;
  },
  activatePane: () => {},
}));
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  showAliasDialog: async (_name, kandidaten) => {
    protokoll.push(`dialog ${kandidaten.map(rel).sort().join(' ')}`);
    return null;
  },
}));
vi.mock('../../../src/renderer/modules/views/views.js', async (importOriginal) => ({
  ...(await importOriginal()),
  showStatusbarHint: (key) => {
    protokoll.push(`meldung ${key}`);
  },
}));

// Die Brücke zum Hauptprozess, wie die Kanäle in files.js, main.js und
// index-views.js sie beantworten.
Object.assign(window.api, {
  basename: (p) => path.basename(p),
  resolveLink: async (basePath, target) => {
    if (!basePath || !target || /^[a-z]+:\/\//i.test(target)) return null;
    try {
      const decoded = decodeURI(target.split('#')[0]);
      return decoded ? path.resolve(path.dirname(basePath), decoded) : null;
    } catch {
      return null;
    }
  },
  fileExists: async (p) => fs.existsSync(p),
  isMarkdownPath: async (p) => /\.(md|markdown|mdown|mkd)$/i.test(path.extname(p)),
  resolveWikiTargetInIndex: async (filePath, basename) =>
    backlinks.resolveWikiTargetInIndex(filePath, basename, wurzel),
  resolveWikiTargetByAlias: async (filePath, basename) =>
    backlinks.resolveWikiTargetByAlias(filePath, basename, wurzel),
  // 4T-002935: Die gemeinsame Ziel-Suche fragen Klick und Panel über den
  // Kanal der Einbettung, registriert weiter unten.
  resolveEmbedTarget: async (basePath, embedPath, kind) =>
    kanaele.get('embed:resolveTarget')(EREIGNIS, { basePath, embedPath, kind }),
  openAttachment: async ({ pfad }) => {
    protokoll.push(`anlage ${rel(pfad)}`);
    return { ok: true };
  },
});

// Jeder Anzeige-Weg wird als erstes Modul seines eigenen Durchgangs geladen.
// Grund: tabs.js liegt mit beiden Modulen in einem Import-Ring; die Attrappe
// von openInPane erreicht nur das Modul, das den Ring betritt, ein im Ring
// mitgeladenes bekäme das echte Öffnen.
const { activateLink } = await import('../../../src/renderer/modules/views/link-navigation.js');
const { state: stateD } = await import('../../../src/renderer/modules/app/app-state.js');
vi.resetModules();
const { extractOutgoingLinks, openOutgoingTarget } =
  await import('../../../src/renderer/modules/panels/panel-outgoing.js');
const { state: stateE } = await import('../../../src/renderer/modules/app/app-state.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');
const { ankerUmbenennenStellen, eigeneAnkerZiele } =
  await import('../../../src/shared/block-anchors.js');

// Die Kanal-Gruppe der Einbettung, registriert gegen eine Attrappe.
const kanaele = new Map();
// Antwort 5 der Steuerung: Die letzte Gruppe fragt auch ohne Bereich.
let ohneBereich = false;
registerEmbedsIpc((name, fn) => kanaele.set(name, fn), {
  areaRootForEvent: () => (ohneBereich ? null : wurzel),
  backlinks,
  subpages,
  embedInhalt,
  MAX_EMBED_BYTES: 1024 * 1024,
});
const EREIGNIS = { sender: { id: 4711 } };

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function schreibe(relPfad, inhalt) {
  const p = path.join(wurzel, relPfad);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, inhalt);
  return p;
}

// Der Bestand: ein Dokument mit Zweitnamen, ein doppelter Name in zwei
// Ordnern, ein Bild und ein PDF, ein Name mit Leerzeichen, ein Ordner, eine
// Unterseite. Jede Quelle liegt in der Wurzel, damit die dokument-relative
// Stufe überall denselben Ordner sieht.
function bestandAnlegen() {
  const basis = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ziel-tafel-'));
  wurzel = path.join(basis, 'bereich');
  schreibe('B.md', '---\naliases: [Bee]\n---\n# B\n\nAbsatz ^blk1\n\n[[Bee#^blk1]]\n');
  schreibe('x/Gleich.md', '# X\n\nAbsatz ^blk1\n\n[[Gleich#^blk1]] [[y/Gleich#^blk1]]\n');
  schreibe('y/Gleich.md', '# Y\n\nAbsatz ^blk1\n');
  schreibe('Ziel.md', '# Kapitel\n\nAbsatz ^blk1\n');
  schreibe('Leer Zeichen.md', '# Leer\n');
  schreibe('Ordner/Innen.md', '# Innen\n');
  schreibe('bild.png', PNG);
  schreibe('doc.pdf', '%PDF-1.4\n');
}

// Je Fall das Soll aller Wege, die ihn sehen. `heute` nennt die bekannte
// Abweichung mit ihrer Gruppe aus der Bestands-Tafel; sie entfällt mit der
// Behebung, und die Zeile prüft danach das Soll.
const MELDUNG = 'meldung outgoing.notOpenable';
const FAELLE = [
  // Gruppe 1: Zweitname.
  {
    id: 'W-Bee',
    text: '[[Bee]]',
    ziel: 'Bee',
    A: 'vorhanden',
    B: ['B.md'],
    D: 'reiter B.md',
    E: 'reiter B.md',
  },
  {
    id: 'E-Bee',
    text: '![[Bee]]',
    B: ['B.md'],
    C: 'B.md',
    E: 'reiter B.md',
  },
  // Gruppe 2: doppelter Name.
  {
    id: 'W-Gleich',
    text: '[[Gleich]]',
    ziel: 'Gleich',
    // 4T-002896, Fehler 3 der Abnahme vom 2026-11-28: Die Anstreichung urteilt
    // wie Klick und Panel.
    A: 'doppelt x/Gleich.md y/Gleich.md',
    B: ['x/Gleich.md', 'y/Gleich.md'],
    D: 'dialog x/Gleich.md y/Gleich.md',
    E: 'dialog x/Gleich.md y/Gleich.md',
  },
  {
    id: 'E-Gleich',
    text: '![[Gleich]]',
    B: ['x/Gleich.md', 'y/Gleich.md'],
    C: 'mehrdeutig x/Gleich.md y/Gleich.md',
    E: 'dialog x/Gleich.md y/Gleich.md',
  },
  // Gruppe 4: fehlendes Ziel, Markdown-Pfad, der nicht trägt.
  {
    id: 'W-Fehlt',
    text: '[[Fehlt]]',
    ziel: 'Fehlt',
    A: 'fehlt',
    B: [],
    D: MELDUNG,
    E: MELDUNG,
  },
  {
    id: 'M-Fehlt',
    text: '[m](Fehlt.md)',
    B: [],
    D: MELDUNG,
    E: MELDUNG,
  },
  // Gruppe 5: Bild und PDF als Markdown-Verweis.
  {
    id: 'M-Bild',
    text: '[p](bild.png)',
    B: [],
    D: 'anlage bild.png',
    E: 'anlage bild.png',
  },
  {
    id: 'M-Pdf',
    text: '[p](doc.pdf)',
    B: [],
    D: 'anlage doc.pdf',
    E: 'anlage doc.pdf',
  },
  // Gruppe 6: spitze Klammern um einen Pfad mit Leerzeichen.
  {
    id: 'M-Leer',
    text: '[l](<Leer Zeichen.md>)',
    B: ['Leer Zeichen.md'],
    D: 'reiter Leer Zeichen.md',
    E: 'reiter Leer Zeichen.md',
  },
  // Gruppe 7: Bild ohne Endung in doppelten eckigen Klammern.
  {
    id: 'W-Bild',
    text: '[[bild]]',
    ziel: 'bild',
    A: 'vorhanden',
    B: ['bild.png'],
    D: 'anlage bild.png',
    E: 'anlage bild.png',
  },
  // Gruppe 10 (gewollt): Ein fehlender Anker öffnet das Dokument am Anfang.
  {
    id: 'W-Anker',
    text: '[[Ziel#Fehlt]]',
    ziel: 'Ziel#Fehlt',
    A: 'anker-fehlt',
    B: ['Ziel.md'],
    D: 'reiter Ziel.md',
    E: 'reiter Ziel.md',
  },
  // Gruppe 12 (gewollt): Ein Markdown-Verweis auf einen Ordner geht an das
  // Öffnen der Anlage, das «Anlage nicht gefunden» meldet. Das Panel folgt
  // mit Gruppe 5 demselben Weg.
  {
    id: 'M-Ordner',
    text: '[o](Ordner/)',
    B: [],
    D: 'anlage Ordner',
    E: 'anlage Ordner',
  },
  // Ohne Abweichung: Name, Pfad-Form, Markdown-Pfad.
  {
    id: 'W-Ziel',
    text: '[[Ziel]]',
    ziel: 'Ziel',
    A: 'vorhanden',
    B: ['Ziel.md'],
    D: 'reiter Ziel.md',
    E: 'reiter Ziel.md',
  },
  {
    id: 'W-Pfad',
    text: '[[y/Gleich]]',
    ziel: 'y/Gleich',
    A: 'vorhanden',
    B: ['y/Gleich.md'],
    D: 'reiter y/Gleich.md',
    E: 'reiter y/Gleich.md',
  },
  { id: 'M-Ziel', text: '[z](Ziel.md)', B: ['Ziel.md'], D: 'reiter Ziel.md', E: 'reiter Ziel.md' },
];

async function indexBereit() {
  const start = path.join(wurzel, 'Ziel.md');
  let r = backlinks.backlinksFor(start, 'test:ziel-tafel', wurzel);
  for (let i = 0; i < 500 && r.status === 'indexing'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    r = backlinks.backlinksFor(start, 'test:ziel-tafel', wurzel);
  }
  expect(r.status).not.toBe('indexing');
}

beforeAll(async () => {
  bestandAnlegen();
  FAELLE.forEach((f, i) => schreibe(`Q${String(i).padStart(2, '0')}.md`, `${f.text}\n`));
  await indexBereit();
});

afterEach(() => {
  protokoll.length = 0;
});

function quelleVon(f) {
  return path.join(wurzel, `Q${String(FAELLE.indexOf(f)).padStart(2, '0')}.md`);
}

function aktiviereQuelle(state, quelle) {
  state.panes[0].tabs = [{ path: quelle, viewMode: 'read' }];
  state.panes[0].activeIndex = 0;
}

// Weg A: das Urteil der Editor-Prüfung über ein Ziel.
function urteilA(quelle, ziel) {
  const r = backlinks.existingWikiTargets(quelle, [ziel], wurzel);
  if (r.ambiguous.includes(ziel)) return 'mehrdeutig';
  // 4T-002896: doppelter Name, mit den Kandidaten.
  const doppelt = (r.duplicateName || []).find((d) => d.target === ziel);
  if (doppelt) return `doppelt ${doppelt.candidates.map(rel).sort().join(' ')}`;
  if (r.brokenAnchor.includes(ziel)) return 'anker-fehlt';
  return r.existing.includes(ziel) ? 'vorhanden' : 'fehlt';
}

function wegA(f) {
  return urteilA(quelleVon(f), f.ziel);
}

// Weg B: die Kanten der Quelle im Verweis-Netz.
function wegB(f) {
  const entry = indexes.get(rootForActiveFile(quelleVon(f), wurzel));
  const { outMap } = buildLinkGraph(entry);
  return (outMap.get(quelleVon(f)) || []).map(rel).sort();
}

// Weg C: der Kanal der Markdown-Einbettung.
async function wegC(f) {
  const a = document.createElement('div');
  a.innerHTML = renderMarkdown(f.text, 'de');
  const embedPath = a.querySelector('[data-embed-path]').getAttribute('data-embed-path');
  const r = await kanaele.get('embed:read')(EREIGNIS, { basePath: quelleVon(f), embedPath });
  if (r.ok) return rel(r.path);
  if (r.error === 'ambiguous')
    return `mehrdeutig ${(r.kandidaten || []).map(rel).sort().join(' ')}`;
  return 'fehlt';
}

// Weg D: der Klick auf den gerenderten Verweis.
async function wegD(f) {
  const quelle = quelleVon(f);
  aktiviereQuelle(stateD, quelle);
  const a = document.createElement('div');
  a.innerHTML = renderMarkdown(f.text, 'de');
  const link = a.querySelector('a[href]');
  await activateLink(0, link.getAttribute('href'), link.classList.contains('wikilink'));
  return protokoll.splice(0).join(' | ');
}

// Weg E: der Eintrag im Panel und sein Klick.
async function wegE(f) {
  const quelle = quelleVon(f);
  aktiviereQuelle(stateE, quelle);
  const links = extractOutgoingLinks(f.text);
  if (links.length === 0) return 'kein Eintrag';
  await openOutgoingTarget(0, links[0], quelle);
  return protokoll.splice(0).join(' | ');
}

const WEGE = { A: wegA, B: wegB, C: wegC, D: wegD, E: wegE };

describe('Wächter-Tafel der Ziel-Suche (4T-002935)', () => {
  for (const f of FAELLE) {
    it(`${f.id} ${f.text}`, async () => {
      const ist = {};
      const erwartet = {};
      for (const [weg, lauf] of Object.entries(WEGE)) {
        if (f[weg] === undefined) continue;
        ist[weg] = await lauf(f);
        erwartet[weg] = f.heute && f.heute[weg] !== undefined ? f.heute[weg] : f[weg];
      }
      expect(ist).toEqual(erwartet);
    });
  }
});

// 4T-002896, Fehler 3 der Abnahme vom 2026-11-28: Weg A urteilt über einen
// doppelten Namen wie die gemeinsame Ziel-Suche. Doppelt ist ein Name nur,
// wenn die dokument-relative Stufe nichts findet; liegt eine der Dateien im
// Ordner der Quelle, ist das Ziel eindeutig, wie beim Klick.
describe('Wächter-Tafel: doppelter Name in der Editor-Prüfung (4T-002896)', () => {
  it('aus der Wurzel: doppelt, auch mit Anker', () => {
    const quelle = path.join(wurzel, 'QD.md');
    expect(urteilA(quelle, 'Gleich')).toBe('doppelt x/Gleich.md y/Gleich.md');
    expect(urteilA(quelle, 'Gleich#^blk1')).toBe('doppelt x/Gleich.md y/Gleich.md');
  });

  it('aus dem Ordner einer der Dateien: eindeutig', () => {
    const quelle = path.join(wurzel, 'x/Gleich.md');
    expect(urteilA(quelle, 'Gleich')).toBe('vorhanden');
    expect(urteilA(quelle, 'Gleich#^blk1')).toBe('vorhanden');
  });

  it('mit Pfad im Verweis: eindeutig', () => {
    const quelle = path.join(wurzel, 'QE.md');
    expect(urteilA(quelle, 'y/Gleich')).toBe('vorhanden');
  });
});

// Weg F: Welche Verweise im eigenen Dokument zieht das Umbenennen mit?
// Soll: genau die, deren Ziel die gemeinsame Suche eindeutig auf das eigene
// Dokument führt, über Zweitname wie über den Namen in der Nachbarschaft.
const F_FAELLE = [
  {
    id: 'F-Bee',
    datei: 'B.md',
    soll: ['[[Bee#^neu]]'],
  },
  { id: 'F-Gleich', datei: 'x/Gleich.md', soll: ['[[Gleich#^neu]] [[y/Gleich#^blk1]]'] },
];

describe('Wächter-Tafel: Anker umbenennen (4T-002935, Gruppe 3)', () => {
  // Wie applyRename (block-props-anchors.js): erst die Suche je Ziel, dann
  // die Stellen.
  async function umbenannt(relPfad) {
    const pfad = path.join(wurzel, relPfad);
    const text = fs.readFileSync(pfad, 'utf8');
    const eigeneZiele = await eigeneAnkerZiele(text, 'blk1', pfad, async (ziel) => {
      const r = await window.api.resolveEmbedTarget(pfad, ziel, 'verweis-name');
      return r && r.ok ? r.path : null;
    });
    const stellen = ankerUmbenennenStellen(text, 'blk1', 'neu', { eigeneZiele });
    let neu = text;
    for (const s of [...stellen].reverse()) neu = neu.slice(0, s.from) + s.insert + neu.slice(s.to);
    return neu.split('\n').filter((z) => z.includes('[['));
  }

  for (const f of F_FAELLE) {
    it(`${f.id} in ${f.datei}`, async () => {
      expect(await umbenannt(f.datei)).toEqual(f.soll);
    });
  }
});

// Antwort 5 der Steuerung vom 2026-11-27 (Option A): Ohne Bereich endet die
// Grenze am Ordner des Dokuments. Klick und Panel melden dann Grund und
// Ausweg; mit Bereich bleibt es bei der bisherigen Meldung.
describe('Wächter-Tafel: Klick ohne Bereich (Antwort 5 der Steuerung)', () => {
  const NACHBAR = '[n](../Nachbar.md)';
  let quelle;

  beforeAll(() => {
    fs.writeFileSync(path.join(path.dirname(wurzel), 'Nachbar.md'), '# Nachbar\n');
    quelle = schreibe('QN.md', `${NACHBAR} [[../Nachbar]]\n`);
  });

  afterEach(() => {
    ohneBereich = false;
  });

  async function klick(text) {
    aktiviereQuelle(stateD, quelle);
    const a = document.createElement('div');
    a.innerHTML = renderMarkdown(text, 'de');
    const link = a.querySelector('a[href]');
    await activateLink(0, link.getAttribute('href'), link.classList.contains('wikilink'));
    return protokoll.splice(0).join(' | ');
  }

  async function panel(text) {
    aktiviereQuelle(stateE, quelle);
    await openOutgoingTarget(0, extractOutgoingLinks(text)[0], quelle);
    return protokoll.splice(0).join(' | ');
  }

  it('ohne Bereich: Meldung mit Grund und Ausweg, in Ansicht und Panel', async () => {
    ohneBereich = true;
    const meldung = 'meldung outgoing.outsideDocumentFolder';
    expect(await klick(NACHBAR)).toBe(meldung);
    expect(await panel(NACHBAR)).toBe(meldung);
    expect(await klick('[[../Nachbar]]')).toBe(meldung);
    expect(await panel('[[../Nachbar]]')).toBe(meldung);
  });

  it('ohne Bereich öffnet ein Ziel im Ordner des Dokuments weiter', async () => {
    ohneBereich = true;
    expect(await klick('[z](Ziel.md)')).toBe('reiter Ziel.md');
  });

  it('mit Bereich bleibt es bei der bisherigen Meldung', async () => {
    expect(await klick(NACHBAR)).toBe(MELDUNG);
    expect(await panel(NACHBAR)).toBe(MELDUNG);
  });

  // Review Runde 2, Zweitblick Nr. 1: Ein Laufwerks-Pfad galt als Schema, und
  // der Klick endete still. Unter Windows liegt das andere Laufwerk außerhalb
  // des Dokument-Ordners; anderswo ist «D:» ein Ordnername, das Ziel fehlt,
  // und es bleibt eine Meldung statt Stille.
  it('ohne Bereich: Klick auf einen Laufwerks-Pfad endet nicht still', async () => {
    ohneBereich = true;
    for (const verweis of ['[d](D:/Fremd/a.md)', '[d](D:\\Fremd\\a.md)']) {
      const ergebnis = await klick(verweis);
      if (process.platform === 'win32') {
        expect(ergebnis).toBe('meldung outgoing.outsideDocumentFolder');
      } else {
        expect(ergebnis).toMatch(/^meldung /);
      }
    }
  });
});
