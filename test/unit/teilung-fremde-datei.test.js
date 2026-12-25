// 4T-003048 (Epic 3E-000463, Story 4S-000846, AK11): Die erste Teilung eines
// großen Dokuments ersetzt nie eine Datei, die nicht zum Dokument gehört.
//
// **Befund.** Eine Datei, deren Name die Form eines Folgeteils hat
// (`Notiz•part-00002.md`), aber keine gültige Zuordnungs-Zeile trägt, öffnet
// ungeteilt. Bei der ersten Teilung bestimmt `baseBasenameOf` den Grundnamen
// aus ihrem Namen, und `writeDocumentParts` schrieb jeden geplanten Teil, ohne
// zu prüfen, ob unter seinem Namen schon eine fremde Datei liegt. So wurde
// `Notiz.md` mit Teil 1 überschrieben; umgekehrt überschrieb die Teilung von
// `Notiz.md` eine fremde `Notiz•part-00002.md` (Messung im Task, 2026-12-04).
//
// **Verhalten nach der Behebung (Option A der Steuerung):** Würde die erste
// Teilung eine vorhandene fremde Datei treffen, unterbleibt sie; das Dokument
// steht ganz in der geöffneten Datei, ohne Teilungs-Frage, und `file:save`
// meldet den Hinweis `fremde-datei` auf demselben Weg wie
// `kein-schnittpunkt`. Der Workflow-Schreibweg speichert ebenso ungeteilt.
// Als letzte Linie scheitert `writeDocumentParts` mit `fremde-datei`, statt zu
// überschreiben, auch bei einer leeren fremden Datei und mit Vergleich.
//
// Alles über `require`, damit die Prüfung dieselben Modul-Instanzen trifft wie
// der Kanal (Vorbild test/unit/speichern-teilungs-frage-verlust.test.js).
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { registerFilesIpc } = require('../../src/main/ipc/files.js');
const saveGuard = require('../../src/main/documents/save-guard.js');
const {
  readStateForSave,
  writeDocumentParts,
} = require('../../src/main/documents/document-parts-io.js');
const { DOKUMENT_SCHWELLE, planeZerlegung } = require('../../src/shared/document-split.js');
const { readPartLine, PART_SEP, PART_INFIX } = require('../../src/shared/document-parts.js');
const {
  createWorkflowContentSteps,
} = require('../../src/main/workflows/workflow-content-steps.js');
const selbstSchreib = require('../../src/main/documents/self-write.js');
const { inDerReihe, mitBegleitdatei } = require('../../src/main/documents/schreib-reihe.js');

const tmpDirs = [];
afterEach(() => {
  selbstSchreib._laufLeeren();
  selbstSchreib._leeren();
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

const lies = (p) => fs.readFileSync(p, 'utf8');
const teilName = (grund, n) => `${grund}${PART_SEP}${PART_INFIX}${String(n).padStart(5, '0')}`;
const NACHBAR = 'Eine fremde Notiz des Anwenders, die nicht zum Dokument gehört.\n';

function ordner() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-teilung-fremd-'));
  tmpDirs.push(d);
  return d;
}

// Ein Dokument über der Dokument-Schwelle mit Überschriften zweiter Ebene, an
// denen sich schneiden lässt; nur ASCII im Füll-Text.
function grossesDokument() {
  const absatz = `${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(40)}\n`;
  const teile = ['# Großes Dokument\n\n'];
  let i = 0;
  while (teile.join('').length < DOKUMENT_SCHWELLE * 1.2) {
    i += 1;
    teile.push(`## Abschnitt ${i}\n\n`);
    for (let k = 0; k < 10; k++) teile.push(absatz, '\n');
  }
  return teile.join('');
}

// Der echte Kanal `file:save`; der nachgebaute Dialog zählt die Fragen und
// antwortet «teilen».
function kanal() {
  const handlers = new Map();
  const fragen = [];
  registerFilesIpc((k, fn) => handlers.set(k, fn), {
    dialog: {
      showMessageBox: async (_owner, optionen) => {
        fragen.push(optionen && optionen.title);
        return { response: 0 };
      },
    },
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
    fragen,
    speichere: (p, text, opts) => handlers.get('file:save')(ev, p, text, opts),
  };
}

// Legt die geöffnete Datei (Stand der Platte) und die fremde Nachbar-Datei an,
// speichert das große Dokument und liefert, was die Prüfungen brauchen.
async function speichereNeben({ geoeffnet, platte = 'kurz\n', nachbar, nachbarText = NACHBAR }) {
  const dir = ordner();
  const datei = path.join(dir, geoeffnet);
  const fremd = path.join(dir, nachbar);
  fs.writeFileSync(datei, platte, 'utf8');
  fs.writeFileSync(fremd, nachbarText, 'utf8');
  const puffer = grossesDokument();
  const k = kanal();
  const ergebnis = await k.speichere(datei, puffer, { expected: platte });
  return { dir, datei, fremd, puffer, ergebnis, fragen: k.fragen };
}

function erwarteUngeteiltMitHinweis(v, nachbarText = NACHBAR) {
  expect(v.ergebnis).toMatchObject({ ok: true, hinweis: 'fremde-datei' });
  // Keine Teilungs-Frage: Die Teilung unterbleibt, bevor gefragt wird.
  expect(v.fragen).toEqual([]);
  // Die fremde Datei bleibt byte-gleich, die geöffnete trägt das ganze Dokument.
  expect(lies(v.fremd)).toBe(nachbarText);
  expect(lies(v.datei)).toBe(v.puffer);
  expect(readPartLine(lies(v.datei))).toBeNull();
  // Kein weiterer Teil entstand im Ordner.
  expect(fs.readdirSync(v.dir).filter((n) => n.endsWith('.md'))).toHaveLength(2);
}

describe('Speichern von Hand: erste Teilung neben einer fremden Datei (AK1, AK2, AK3)', () => {
  it('geöffnete Datei mit Folgeteil-Namen ohne Zuordnungs-Zeile: Notiz.md bleibt byte-gleich', async () => {
    const v = await speichereNeben({
      geoeffnet: `${teilName('Notiz', 2)}.md`,
      nachbar: 'Notiz.md',
    });
    erwarteUngeteiltMitHinweis(v);
  });

  it('geöffnete Notiz.md neben einer fremden Folgeteil-Datei: die fremde bleibt byte-gleich', async () => {
    const v = await speichereNeben({
      geoeffnet: 'Notiz.md',
      nachbar: `${teilName('Notiz', 2)}.md`,
    });
    erwarteUngeteiltMitHinweis(v);
  });

  it('eine leere fremde Datei zählt ebenso als vorhanden', async () => {
    const v = await speichereNeben({
      geoeffnet: 'Notiz.md',
      nachbar: `${teilName('Notiz', 2)}.md`,
      nachbarText: '',
    });
    erwarteUngeteiltMitHinweis(v, '');
  });

  it('Datei mit ungültigem Grundnamen in der Zuordnungs-Zeile: Notiz.md bleibt byte-gleich', async () => {
    const platte = '---\ndoc-part: v1|2|../Fremd/Notiz\n---\nkurz\n';
    const v = await speichereNeben({
      geoeffnet: `${teilName('Notiz', 2)}.md`,
      platte,
      nachbar: 'Notiz.md',
    });
    expect((await readStateForSave(v.datei)).geteilt).toBe(false);
    erwarteUngeteiltMitHinweis(v);
  });

  it('Regression: ohne fremde Datei wird wie bisher gefragt und geteilt', async () => {
    const dir = ordner();
    const datei = path.join(dir, 'Notiz.md');
    fs.writeFileSync(datei, 'kurz\n', 'utf8');
    const k = kanal();
    const ergebnis = await k.speichere(datei, grossesDokument(), { expected: 'kurz\n' });
    expect(ergebnis.ok).toBe(true);
    expect(ergebnis.hinweis).toBeUndefined();
    expect(k.fragen).toEqual(['split.announceTitle']);
    expect(readPartLine(lies(datei))).toEqual(expect.objectContaining({ index: 1, base: 'Notiz' }));
    expect(fs.existsSync(path.join(dir, `${teilName('Notiz', 2)}.md`))).toBe(true);
  });
});

// Eine Tabellen-Datei der Datenbank mit `anzahl` Datensätzen zu rund 1 KB
// (Vorbild test/unit/workflow-geteilte-dokumente.test.js).
function tabelle(anzahl) {
  const zeilen = ['---', 'db-table:', '  fields:', '    - name: name', '    - name: text', '---'];
  zeilen.push('', '```perspective-records');
  for (let i = 1; i <= anzahl; i++) {
    zeilen.push(`|- id="r-${String(i).padStart(5, '0')}"`, `| Name ${i}`, `| ${'x'.repeat(1000)}`);
  }
  zeilen.push('```', '');
  return zeilen.join('\n');
}

function welt() {
  const root = ordner();
  const schritte = createWorkflowContentSteps({
    windows: new Map(),
    backlinks: { bufferTextFor: () => null, bufferOwnerFor: () => null },
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddOnSave: async () => {},
    bufferRequests: { request: async () => ({ ok: false, code: 'bufferUnavailable' }) },
  });
  const ctx = {
    root,
    owner: {},
    event: { sender: { id: 1 } },
    workflowAbs: path.join(root, 'Workflows', 'Ablauf.md'),
  };
  const lauf = (keyword, args) =>
    selbstSchreib.imWorkflowLauf(() =>
      schritte.runContentStep(ctx, { line: 3, keyword, args, source: null, position: null }),
    );
  return { root, lauf };
}

describe('Workflow-Schreibweg: erste Teilung neben einer fremden Datei (AK2, AK3)', () => {
  it('Tabellen-Datei mit Folgeteil-Namen: Tab.md bleibt byte-gleich, gespeichert wird ungeteilt', async () => {
    const w = welt();
    const name = `${teilName('Tab', 2)}.md`;
    const pfad = path.join(w.root, name);
    const fremd = path.join(w.root, 'Tab.md');
    fs.writeFileSync(pfad, tabelle(680));
    fs.writeFileSync(fremd, NACHBAR);
    const res = await w.lauf('replace', [name, '| Name 1\n', `| ${'z'.repeat(60000)}\n`]);
    expect(res.ok).toBe(true);
    // 4T-003197 (AK2): Allein die fremde Datei verhindert die Teilung; die
    // Wirkung nennt den Grund.
    expect(res.effect).toMatchObject({ kind: 'edited', hinweis: 'fremde-datei' });
    expect(lies(fremd)).toBe(NACHBAR);
    const danach = lies(pfad);
    expect(readPartLine(danach)).toBeNull();
    expect(danach).toContain('z'.repeat(60000));
    expect(fs.readdirSync(w.root).filter((n) => n.endsWith('.md'))).toHaveLength(2);
  });
});

describe('Letzte Linie: writeDocumentParts ersetzt keine fremde Datei (AK5)', () => {
  function plan(text) {
    const p = planeZerlegung({ text, base: 'Notiz', schwelle: 2000 });
    expect(p.geteilt).toBe(true);
    return p;
  }
  const text = Array.from({ length: 6 }, (_, i) => `## Abschnitt ${i}\n${'x'.repeat(900)}\n`).join(
    '',
  );

  it('mit Vergleich und einer leeren fremden Datei unter einem neuen Teil-Namen: scheitert', async () => {
    const dir = ordner();
    const kopf = path.join(dir, 'Notiz.md');
    const fremd = path.join(dir, `${teilName('Notiz', 2)}.md`);
    fs.writeFileSync(kopf, 'kurz\n');
    fs.writeFileSync(fremd, '');
    const stand = await readStateForSave(kopf);
    // Im Platz der Schreib-Reihe wie der Kanal, damit der Vergleich überhaupt läuft.
    const teile = plan(text).teile;
    const pfade = teile.map((t) => path.join(dir, `${t.basename}.md`));
    const res = await inDerReihe(mitBegleitdatei(pfade), () =>
      writeDocumentParts(kopf, teile, { vergleich: stand.teile }),
    );
    expect(res).toMatchObject({ ok: false, code: 'fremde-datei', pfad: fremd });
    expect(lies(fremd)).toBe('');
    expect(lies(kopf)).toBe('kurz\n');
  });

  it('ohne Vergleich und einer fremden Datei unter einem neuen Teil-Namen: scheitert', async () => {
    const dir = ordner();
    const kopf = path.join(dir, 'Notiz.md');
    const fremd = path.join(dir, `${teilName('Notiz', 3)}.md`);
    fs.writeFileSync(kopf, 'kurz\n');
    fs.writeFileSync(fremd, NACHBAR);
    const res = await writeDocumentParts(kopf, plan(text).teile);
    expect(res).toMatchObject({ ok: false, code: 'fremde-datei', pfad: fremd });
    expect(lies(fremd)).toBe(NACHBAR);
    expect(lies(kopf)).toBe('kurz\n');
  });

  it('bekannte Teile eines geteilten Dokuments werden weiter überschrieben', async () => {
    const dir = ordner();
    const kopf = path.join(dir, 'Notiz.md');
    expect((await writeDocumentParts(kopf, plan(text).teile)).ok).toBe(true);
    const stand = await readStateForSave(kopf);
    expect(stand.geteilt).toBe(true);
    const neu = planeZerlegung({
      text: stand.text.replace('## Abschnitt 3\n', '## Abschnitt 3\ngeändert\n'),
      base: 'Notiz',
      schwelle: 2000,
      bestand: stand.teile,
    });
    expect(neu.teile.some((t) => t.index > 1 && t.geaendert && !t.neu)).toBe(true);
    const res = await writeDocumentParts(kopf, neu.teile);
    expect(res.ok).toBe(true);
    expect((await readStateForSave(kopf)).text).toContain('geändert');
  });
});
