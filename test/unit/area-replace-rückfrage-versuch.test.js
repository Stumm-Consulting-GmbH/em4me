// Zug 3E-000406, Nachzug auf 1.164.0 (Zweitblick vom 2026-12-09, Befund 5):
// Prüf-Lücken des Ersetzens im Bereich (src/main/area/area-replace.js) an der
// Rückfrage zur geänderten Tabellen-Definition.
//
// Belegt werden:
// - Die Rückfrage ohne Dialog läuft in der Planung im gehaltenen Platz
//   (`planen` von `mitErneutemVersuch`). Nach einem Zusammenstoß plant der
//   erneute Versuch auf dem frisch gelesenen Stand und ruft sie dort noch einmal
//   auf; geschrieben wird der Plan dieses Versuchs, und genau er wird belegt,
//   einmal.
// - Endet der Lauf nach dem dritten Zusammenstoß, hat jeder Versuch gefragt, und
//   es entsteht kein Beleg.
// - Hält die Rückfrage einen Wechsel der Ablage-Form an und weist der am
//   Baustein eingehängte Schutz ab, gilt dessen Grund. Den Fall der
//   verschiebenden Änderung deckt test/unit/area-replace.test.js; hier steht
//   allein die Ablage-Form.
//
// Geprüft wird an der realen Konstellation wie in area-replace.test.js: echter
// Bereichs-Ordner, Fundstellen aus einem echten Suchlauf, echter
// Schreib-Baustein, echte Rückfrage und echter Beleg-Schritt. Der fremde
// Schreiber kommt über die Zwangs-Sicherung, die der Baustein unmittelbar vor
// dem Schreiben ruft. Alle Module kommen über createRequire aus einem
// Modul-Graphen, weil der Vorrat der Suche Modul-Zustand ist.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { sucheImBereich, gibBereichsVorratFrei } = require('../../src/main/area/area-search.js');
const { createAreaReplace } = require('../../src/main/area/area-replace.js');
const { createMddHistory } = require('../../src/main/documents/mdd-history.js');
const { clearAllBufferOverlays } = require('../../src/main/backlinks.js');
const reihe = require('../../src/main/documents/schreib-reihe.js');
const {
  erzeugeDefinitionsRueckfrage,
} = require('../../src/main/database/definitions-rueckfrage.js');
const {
  erzeugeDefinitionsBelegBeimSpeichern,
} = require('../../src/main/database/definitions-beleg.js');
const {
  erzeugeDefinitionsSchutz,
  mitBereichsWurzel,
} = require('../../src/main/database/definitions-schutz.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');

let tmpDirs = [];

afterEach(() => {
  reihe.setzeSperrFassung(null);
  reihe._ruecksetzenFuerPruefungen();
  clearAllBufferOverlays();
  gibBereichsVorratFrei();
  for (const dir of tmpDirs) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  tmpDirs = [];
});

function makeRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-ersetzen-versuch-'));
  tmpDirs.push(dir);
  return dir;
}

function write(root, rel, content) {
  const p = path.join(root, rel);
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

const lies = (p) => fs.readFileSync(p, 'utf8');
const mddPfad = (p) => p.replace(/\.md$/, '.mdd');

// Ein echter Suchlauf, dessen Treffer nach Datei gebündelt werden, in der Form,
// die der Anzeige-Prozess schickt (Vorbild `auswahl` in area-replace.test.js).
async function auswahl(root, muster) {
  const ergebnis = await sucheImBereich(root, { muster, flags: 'gm', generation: 1 });
  const nachPfad = new Map();
  for (const treffer of ergebnis.treffer) {
    const pfad = treffer.sprung.kennung;
    if (!nachPfad.has(pfad)) nachPfad.set(pfad, { pfad, offsets: [] });
    nachPfad.get(pfad).offsets.push(treffer.sprung.offset);
  }
  return [...nachPfad.values()];
}

// Zahl der Belege einer geänderten Definition in der Beleg-Datei neben `datei`.
function definitionsBelege(datei) {
  const beleg = datei.replace(/\.md$/, '.mddl');
  return fs.existsSync(beleg) ? (lies(beleg).match(/kind="definition"/g) || []).length : 0;
}

// Die Strecke mit echter Rückfrage und echtem Beleg-Schritt. Beide sind in eine
// Hülle gelegt, die jeden Aufruf mitschreibt und unverändert weiterreicht.
// `recordMddOnSave` ist die Zwangs-Sicherung; ohne Angabe die der echten
// Historie bei abgeschalteter Historisierung.
function strecke(root, recordMddOnSave) {
  const sicht = () => ({ status: 'ready', sicht: null, meta: { wurzel: root } });
  const rueckfrage = erzeugeDefinitionsRueckfrage({
    tabellenSicht: sicht,
    erweiterungAktiv: () => true,
    // Dieser Weg fragt nie; ein Aufruf des Fensters wäre ein Fehler.
    frage: async () => {
      throw new Error('Das Ersetzen im Bereich öffnet kein Meldungs-Fenster');
    },
    t: (_f, key) => key,
  });
  const beleg = erzeugeDefinitionsBelegBeimSpeichern({
    tabellenSicht: sicht,
    sperrVerwaltung: erzeugeSperrVerwaltung({ leseKonfig: async () => undefined }),
    erweiterungAktiv: () => true,
    jetzt: () => '2026-12-09T10:00:00Z',
    herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
  });
  const store = {
    get: (schluessel, vorgabe) => (schluessel === 'historyEnabled' ? false : vorgabe),
  };
  const historie = createMddHistory({
    getStore: () => store,
    areaOfWindow: () => ({ rootPath: root }),
    readAreaHistoryDefault: async () => undefined,
  });
  const rueckfragen = [];
  const belege = [];
  const { ersetzeImBereich } = createAreaReplace({
    resolveHistoryFor: historie.resolveHistoryFor,
    recordMddOnSave: recordMddOnSave || historie.recordMddOnSave,
    definitionsRueckfrage: async (angaben) => {
      rueckfragen.push(angaben);
      return rueckfrage(angaben);
    },
    definitionsBeleg: async (angaben) => {
      belege.push(angaben);
      return beleg(angaben);
    },
  });
  return { ersetzeImBereich, rueckfragen, belege };
}

describe('Bereichsweites Ersetzen: Rückfrage und Beleg beim erneuten Versuch (Zug 3E-000406)', () => {
  // Eine Tabelle in der Tabellen-Form mit Datensatz-Block. Die Suche hält sie
  // ohne den Inhalt des Blocks; eine fremde Änderung gleicher Länge innerhalb
  // des Blocks lässt die Fundstellen gelten (`istDerselbeStand`), ist aber ein
  // anderer Stand der Datei. So plant der erneute Versuch wirklich auf einem
  // frischen Stand und nicht auf dem der Suche.
  const tabelle = (wert) =>
    '---\ndb-table:\n  lastId: 1\n  fields:\n    - name: Notiz\n    - name: titel\n---\n\n' +
    `# Bücher\n\n\`\`\`perspective-records\n|- id="r-00001"\n| ${wert}\n| Lem\n\`\`\`\n`;
  const VORHER = tabelle('Solaris');
  const FREMD = tabelle('Polaris');
  const FREMD_2 = tabelle('Zolaris');

  const auftragFuer = (dateien) => ({ muster: 'Notiz', flags: 'gm', ersetzung: 'Merk', dateien });

  it('fragt nach einem Zusammenstoß auf dem frischen Stand erneut und belegt genau den geschriebenen Plan', async () => {
    const root = makeRoot();
    const buecher = write(root, 'Bücher.md', VORHER);
    const gefunden = await auswahl(root, 'Notiz');
    // Die erste Sicherung schiebt den fremden Stand ein: Der Vergleich
    // unmittelbar vor dem Schreiben meldet den Zusammenstoß.
    let sicherungen = 0;
    const { ersetzeImBereich, rueckfragen, belege } = strecke(root, async () => {
      sicherungen += 1;
      if (sicherungen === 1) fs.writeFileSync(buecher, FREMD, 'utf8');
      return { ok: true };
    });

    const ergebnis = await ersetzeImBereich(root, auftragFuer(gefunden));

    expect(ergebnis).toEqual({
      geaendert: [{ pfad: buecher, anzahl: 1 }],
      fehlgeschlagen: [],
      veraendert: [],
    });
    expect(sicherungen).toBe(2);
    // Je Versuch eine Rückfrage, die zweite gegen den frisch gelesenen Stand.
    expect(rueckfragen).toHaveLength(2);
    expect(rueckfragen.map((r) => r.ohneFrage)).toEqual([true, true]);
    expect(rueckfragen[0].alterText).toBe(VORHER);
    expect(rueckfragen[1].alterText).toBe(FREMD);
    // Geschrieben ist der Plan des zweiten Versuchs: die Ersetzung samt
    // Schema-Schritt auf dem fremden Stand, dessen Änderung erhalten bleibt.
    const geschrieben = lies(buecher);
    expect(geschrieben).toContain('    - name: Merk\n    - name: titel\n');
    expect(geschrieben).toContain('      op: renameField\n      from: Notiz\n      to: Merk\n');
    expect(geschrieben).toContain('| Polaris\n');
    expect(geschrieben).not.toContain('Solaris');
    // Genau ein Beleg, aus dem Plan des schreibenden Versuchs.
    expect(belege).toHaveLength(1);
    expect(belege[0]).toMatchObject({ pfad: buecher, bereichsWurzel: root, alterText: FREMD });
    expect(belege[0].neuerText).toContain('| Polaris\n');
    expect(belege[0].schritte).toHaveLength(1);
    expect(definitionsBelege(buecher)).toBe(1);
    expect(lies(buecher.replace(/\.md$/, '.mddl'))).toContain(
      'action="renameField" field="Notiz" newName="Merk"',
    );
  });

  it('fragt bei jedem der drei Versuche und belegt nach dem dritten Zusammenstoß nichts', async () => {
    const root = makeRoot();
    const buecher = write(root, 'Bücher.md', VORHER);
    const gefunden = await auswahl(root, 'Notiz');
    // Jede Sicherung schiebt einen weiteren fremden Stand ein.
    const fremde = [FREMD, FREMD_2, VORHER];
    let sicherungen = 0;
    const { ersetzeImBereich, rueckfragen, belege } = strecke(root, async () => {
      fs.writeFileSync(buecher, fremde[sicherungen], 'utf8');
      sicherungen += 1;
      return { ok: true };
    });

    const ergebnis = await ersetzeImBereich(root, auftragFuer(gefunden));

    expect(ergebnis).toEqual({ geaendert: [], fehlgeschlagen: [], veraendert: [buecher] });
    expect(sicherungen).toBe(3);
    expect(rueckfragen.map((r) => r.alterText)).toEqual([VORHER, FREMD, FREMD_2]);
    expect(lies(buecher)).toBe(VORHER);
    expect(belege).toEqual([]);
    expect(definitionsBelege(buecher)).toBe(0);
  });
});

describe('Bereichsweites Ersetzen: Wechsel der Ablage-Form mit eingehängtem Schutz (Zug 3E-000406)', () => {
  const KARTEI =
    '---\ndb-table:\n  storage: cards\n  fields:\n    - name: Notiz\n    - name: titel\n---\n\n# Bücher\n';

  // Hängt den echten Schutz ein wie die Verdrahtung (Vorbild `haengeSchutzEin`
  // in area-replace.test.js). `urteile` nennt je Urteil die gefragte Datei.
  function haengeSchutzEin(root, define) {
    const urteile = [];
    const schutz = erzeugeDefinitionsSchutz({
      tabellenSicht: () => ({ status: 'ready', meta: { wurzel: root } }),
      rechteFuer: async () => ({
        status: 'ready',
        rolle: 'assistant',
        rechte: { Bücher: { create: true, update: true, delete: true, define } },
      }),
      erweiterungAktiv: () => true,
    });
    const mitWurzel = mitBereichsWurzel(schutz, () => [root]);
    reihe.setzeDefinitionsPruefung((frage) => {
      urteile.push(path.basename(frage.pfad));
      return mitWurzel(frage);
    });
    return urteile;
  }

  it.each([
    ['ohne die Erlaubnis define gilt der Grund des Schutzes', false, 'defineNichtErlaubt'],
    ['mit der Erlaubnis define gilt der Grund der Rückfrage', true, 'definitionAblageForm'],
  ])('%s', async (_name, define, grund) => {
    const root = makeRoot();
    const kartei = write(root, 'Bücher.md', KARTEI);
    const gefunden = await auswahl(root, 'cards');
    const urteile = haengeSchutzEin(root, define);
    const { ersetzeImBereich, rueckfragen, belege } = strecke(root);

    const ergebnis = await ersetzeImBereich(root, {
      muster: 'cards',
      flags: 'gm',
      ersetzung: 'table',
      dateien: gefunden,
    });

    expect(ergebnis).toEqual({
      geaendert: [],
      fehlgeschlagen: [{ pfad: kartei, grund }],
      veraendert: [],
    });
    // Die Rückfrage hat angehalten, danach hat der Schutz einmal vorab
    // geurteilt; bis zum Schreiben im Baustein kam der Lauf nicht.
    expect(rueckfragen).toHaveLength(1);
    expect(urteile).toEqual(['Bücher.md']);
    expect(lies(kartei)).toBe(KARTEI);
    expect(fs.existsSync(mddPfad(kartei))).toBe(false);
    expect(belege).toEqual([]);
    expect(definitionsBelege(kartei)).toBe(0);
  });
});
