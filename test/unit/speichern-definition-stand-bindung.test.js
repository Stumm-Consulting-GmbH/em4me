// Zug 3E-000406, Nachzug auf 1.164.0 (Zweitblick vom 2026-12-09, Befunde 1 bis 3):
// Die Rückfrage zu einer im Text geänderten Tabellen-Definition steht im Vorlauf
// der Kanäle `file:save` und `file:saveAs` (src/main/ipc/files.js), außerhalb
// der Schreib-Reihe. Ihr Ergebnis ist an den Stand gebunden, den sie gesehen
// hat (`vorlaufGilt` in src/main/ipc/files-speichern.js).
//
// Belegt werden:
// - Befund 2: Ändert sich die Datei zwischen Rückfrage und Schreiben, gilt die
//   Antwort nicht mehr. Speichern endet mit `conflict`, Speichern unter mit
//   `collision`; geschrieben und belegt wird nichts. Das gilt auch dann, wenn
//   der fremde Stand die neue Definition schon trägt.
// - Befund 3: Hat der Vorlauf nicht gefragt, weil die Definition gegen seinen
//   Stand unverändert war, und findet die Reihe einen Stand vor, gegen den sie
//   geändert wäre, endet der Weg ebenso. Bleibt die Definition auch gegen den
//   vorgefundenen Stand unverändert, wird wie bisher geschrieben.
// - Befund 1: Speichern unter auf die Kopf-Datei eines geteilten Dokuments liest
//   den Stand des Ziels im Vorlauf mit demselben Leser wie die Versuche
//   (`readDiskState`), nicht zusammengesetzt; sonst gliche der gesehene Stand dem
//   vorgefundenen nie.
//   Seit 4T-003181 (Bündel 3E-000492) läuft «Speichern unter» auf eine Datei
//   desselben geteilten Dokuments als Speichern dieses Dokuments; der Fall
//   belegt seither, dass auch dieser Weg schreibt, statt im Zusammenstoß zu enden.
//
// Geprüft wird an der realen Konstellation: echter Datei-Ordner, echte Kanäle,
// echter Schreib-Baustein mit eingehängtem Schutz, echte Rückfrage und echter
// Beleg-Schritt. Nachgebaut sind das Meldungs-Fenster (es antwortet mit dem
// Knopf des Falls und schiebt, wo der Fall es verlangt, vorher einen fremden
// Stand ein) und die Sicht des Index. Wo der Einschub zwischen Vorlauf und Reihe
// liegen muss, ersetzt die Prüfung den Leser im Modul-Zwischenspeicher und lädt
// files.js frisch (Vorbild `kanalMitErsatz` in
// test/unit/speichern-über-den-baustein.test.js).
//
// Alles über `require`, damit die Prüfung dieselben Modul-Instanzen trifft wie
// der Kanal.
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PFAD_KANAELE = require.resolve('../../src/main/ipc/files.js');
const PFAD_IO = require.resolve('../../src/main/documents/document-parts-io.js');
const PFAD_WAECHTER = require.resolve('../../src/main/documents/save-guard.js');

const { registerFilesIpc } = require(PFAD_KANAELE);
const saveGuard = require(PFAD_WAECHTER);
const { readStateForSave } = require(PFAD_IO);
const reihe = require('../../src/main/documents/schreib-reihe.js');
const {
  erzeugeDefinitionsRueckfrage,
} = require('../../src/main/database/definitions-rueckfrage.js');
const {
  erzeugeDefinitionsBelegBeimSpeichern,
} = require('../../src/main/database/definitions-beleg.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { belegPfadFuer } = require('../../src/main/database/change-log.js');
const { leseBelege } = require('../../src/shared/database/change-record.js');
const { writePartLine, buildPartBasename } = require('../../src/shared/document-parts.js');
const DE = require('../../src/i18n/fragments/de/database.json');

const KOPF = ['---', 'db-table:', '  lastId: 2', '  fields:'];
const FELDER = [
  '    - name: title',
  '      label: Title',
  '    - name: author',
  '      label: Author',
  '    - name: pages',
  '      type: number',
  '      label: Pages',
];
const RUMPF = [
  '---',
  '',
  '# Library',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Solaris',
  '| Lem',
  '| 224',
  '|- id="r-00002"',
  '| Erdsee',
  '| Le Guin',
  '| 320',
  '```',
  '',
];
const TABELLE = [...KOPF, ...FELDER, ...RUMPF].join('\n');
// pages vor author: Die Zellen der Datensätze rückten in andere Felder.
const UMSORTIERT = [
  ...KOPF,
  ...FELDER.slice(0, 2),
  ...FELDER.slice(4),
  ...FELDER.slice(2, 4),
  ...RUMPF,
].join('\n');
// Ein fremder Stand mit derselben Definition wie TABELLE und anderem Rumpf.
const FREMD_ALTE_DEFINITION = TABELLE.replace('| Solaris', '| Polaris');
// Ein fremder Stand, der die neue Definition (UMSORTIERT) schon trägt.
const FREMD_NEUE_DEFINITION = UMSORTIERT.replace('| Solaris', '| Polaris');
// Der eigene Text ändert allein den Rumpf; die Definition bleibt die von TABELLE.
const NUR_RUMPF = TABELLE.replace('# Library', '# Library\n\nEin neuer Absatz.');

const KNOPF_NUR_TEXT = 0;

let tmpDirs = [];
afterEach(() => {
  reihe.setzeSperrFassung(null);
  reihe._ruecksetzenFuerPruefungen();
  for (const d of tmpDirs) {
    fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  tmpDirs = [];
});

const lies = (p) => fs.readFileSync(p, 'utf8');

function tabellenDatei(text = TABELLE) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-standbindung-'));
  tmpDirs.push(dir);
  const datei = path.join(dir, 'Library.md');
  fs.writeFileSync(datei, text, 'utf8');
  return { dir, datei };
}

// Das Meldungs-Fenster: schreibt jede Frage mit, lässt vor der Antwort
// `waehrendDerFrage` laufen (der fremde Schreiber) und antwortet mit `knopf`.
function fenster(knopf, waehrendDerFrage = null) {
  const fragen = [];
  const frage = async (_fenster, optionen) => {
    fragen.push(optionen);
    if (waehrendDerFrage) waehrendDerFrage();
    return { response: knopf };
  };
  return { fragen, frage };
}

function belegeIn(datei) {
  const pfad = belegPfadFuer(datei);
  return fs.existsSync(pfad) ? leseBelege(lies(pfad)).belege : [];
}

// Die Kanäle mit echter Rückfrage und echtem Beleg-Schritt. Am Baustein hängt
// ein Schutz, der stets erlaubt, wie in der Verdrahtung immer einer hängt.
// `registrieren` ist `registerFilesIpc` oder die frisch geladene Fassung aus
// `kanalMitErsatz`.
function kanaele(dir, datei, frage, registrieren = registerFilesIpc) {
  const sicht = () => ({ status: 'ready', sicht: null, meta: { wurzel: dir } });
  const handlers = new Map();
  reihe.setzeDefinitionsPruefung(async () => ({ abgewiesen: false, lage: 'erlaubt' }));
  registrieren((k, fn) => handlers.set(k, fn), {
    dialog: { showSaveDialog: async () => ({ canceled: false, filePath: datei }) },
    senderWindow: () => ({ id: 1 }),
    areaOfWindow: () => null,
    tForWindow: (_win, k) => DE[k] || k,
    isMddPath: () => false,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    watchFile: () => {},
    unwatchFile: () => {},
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddExternalOnOpen: async () => {},
    recordMddOnSave: async () => ({ ok: true }),
    saveGuard,
    pushRecent: () => {},
    getStore: () => null,
    readAreaLinks: async () => [],
    definitionsBeleg: erzeugeDefinitionsBelegBeimSpeichern({
      tabellenSicht: sicht,
      sperrVerwaltung: erzeugeSperrVerwaltung({ leseKonfig: async () => undefined }),
      erweiterungAktiv: () => true,
      jetzt: () => '2026-12-09T10:00:00Z',
      herkunft: () => ({ benutzer: 'anna', rechner: 'pc-1' }),
    }),
    definitionsRueckfrage: erzeugeDefinitionsRueckfrage({
      tabellenSicht: sicht,
      erweiterungAktiv: () => true,
      frage,
      t: (_fenster, key) => DE[key] || key,
    }),
  });
  const ev = { sender: { id: 1 } };
  return {
    speichere: (text, opts = {}) => handlers.get('file:save')(ev, datei, text, opts),
    speichereUnter: (text) => handlers.get('file:saveAs')(ev, datei, text),
  };
}

// Ersetzt die Exporte von Modulen im Zwischenspeicher, lädt files.js frisch
// gegen sie und stellt danach den Ursprung wieder her (Vorbild `kanalMitErsatz`
// in speichern-über-den-baustein.test.js).
function kanalMitErsatz(ersatz) {
  const vorher = new Map();
  for (const p of Object.keys(ersatz)) vorher.set(p, require(p));
  const gesichert = require.cache[PFAD_KANAELE];
  try {
    delete require.cache[PFAD_KANAELE];
    for (const [p, bau] of Object.entries(ersatz)) require.cache[p].exports = bau(vorher.get(p));
    return require(PFAD_KANAELE).registerFilesIpc;
  } finally {
    for (const [p, echt] of vorher) require.cache[p].exports = echt;
    require.cache[PFAD_KANAELE] = gesichert;
  }
}

// Die Kanäle, bei denen ein fremder Schreiber `fremd` in die Datei legt,
// unmittelbar bevor der Weg sie zum zweiten Mal liest. Der erste Aufruf des
// Lesers ist bei beiden Wegen der Vorlauf vor der Reihe, der zweite das Lesen
// im gehaltenen Platz (Speichern) beziehungsweise der erste Versuch (Speichern
// unter).
function kanaeleMitEinschubVorDerReihe(dir, datei, frage, fremd) {
  const zaehler = { speichern: 0, unter: 0 };
  const registrieren = kanalMitErsatz({
    [PFAD_IO]: (echt) => ({
      ...echt,
      readStateForSave: async (p) => {
        zaehler.speichern += 1;
        if (zaehler.speichern === 2) fs.writeFileSync(datei, fremd, 'utf8');
        return echt.readStateForSave(p);
      },
    }),
    [PFAD_WAECHTER]: (echt) => ({
      ...echt,
      readDiskState: async (p) => {
        zaehler.unter += 1;
        if (zaehler.unter === 2) fs.writeFileSync(datei, fremd, 'utf8');
        return echt.readDiskState(p);
      },
    }),
  });
  return kanaele(dir, datei, frage, registrieren);
}

// Beide Wege mit dem Ausgang, den ein nicht mehr gültiger Vorlauf je Weg hat.
const WEGE = [
  ['Speichern', (wege, text) => wege.speichere(text), { ok: false, reason: 'conflict' }],
  [
    'Speichern unter',
    (wege, text) => wege.speichereUnter(text),
    { ok: false, reason: 'collision', code: 'collision' },
  ],
];

describe('Befund 2: Die Antwort auf die Rückfrage gilt nur für den gesehenen Stand', () => {
  it.each(WEGE)(
    '%s: ändert sich die Datei während der Frage, wird nichts geschrieben und nichts belegt',
    async (_name, schreibe, ausgang) => {
      const { dir, datei } = tabellenDatei();
      const { fragen, frage } = fenster(KNOPF_NUR_TEXT, () =>
        fs.writeFileSync(datei, FREMD_ALTE_DEFINITION, 'utf8'),
      );
      const antwort = await schreibe(kanaele(dir, datei, frage), UMSORTIERT);
      expect(antwort).toMatchObject(ausgang);
      // Gefragt wurde genau einmal, zum Stand vor dem fremden Schreiben.
      expect(fragen).toHaveLength(1);
      expect(lies(datei)).toBe(FREMD_ALTE_DEFINITION);
      expect(belegeIn(datei)).toEqual([]);
    },
  );

  // Die Bindung hängt am Stand, nicht an der Definition: Auch ein fremder Stand,
  // gegen den die eigene Definition unverändert wäre, ist nicht der gesehene.
  it.each(WEGE)(
    '%s: auch ein fremder Stand mit der neuen Definition hebt die Antwort auf',
    async (_name, schreibe, ausgang) => {
      const { dir, datei } = tabellenDatei();
      const { fragen, frage } = fenster(KNOPF_NUR_TEXT, () =>
        fs.writeFileSync(datei, FREMD_NEUE_DEFINITION, 'utf8'),
      );
      const antwort = await schreibe(kanaele(dir, datei, frage), UMSORTIERT);
      expect(antwort).toMatchObject(ausgang);
      expect(fragen).toHaveLength(1);
      expect(lies(datei)).toBe(FREMD_NEUE_DEFINITION);
      expect(belegeIn(datei)).toEqual([]);
    },
  );

  it('Speichern unter nennt beim Zusammenstoß das Ziel', async () => {
    const { dir, datei } = tabellenDatei();
    const { frage } = fenster(KNOPF_NUR_TEXT, () =>
      fs.writeFileSync(datei, FREMD_ALTE_DEFINITION, 'utf8'),
    );
    const antwort = await kanaele(dir, datei, frage).speichereUnter(UMSORTIERT);
    expect(antwort).toEqual({ ok: false, reason: 'collision', code: 'collision', pfad: datei });
  });

  // Gegenstück: Bleibt die Datei während der Frage, wie sie war, gilt die Antwort.
  it.each(WEGE)(
    '%s: bei unverändertem Stand wird nach der Antwort geschrieben und belegt',
    async (_name, schreibe) => {
      const { dir, datei } = tabellenDatei();
      const { fragen, frage } = fenster(KNOPF_NUR_TEXT);
      const antwort = await schreibe(kanaele(dir, datei, frage), UMSORTIERT);
      expect(antwort).toMatchObject({ ok: true, definitionNurText: true });
      expect(fragen).toHaveLength(1);
      expect(lies(datei)).toBe(UMSORTIERT);
      expect(belegeIn(datei)).toHaveLength(1);
    },
  );
});

describe('Befund 3: Ein Vorlauf ohne Rückfrage gilt nur, solange auch in der Reihe keine fällig wäre', () => {
  it.each(WEGE)(
    '%s: wäre die Definition gegen den vorgefundenen Stand geändert, wird nicht geschrieben',
    async (_name, schreibe, ausgang) => {
      const { dir, datei } = tabellenDatei();
      const { fragen, frage } = fenster(KNOPF_NUR_TEXT);
      // Zwischen Vorlauf und Reihe sortiert ein anderer die Felder um. Der
      // eigene Text trägt noch die alte Reihenfolge und änderte sie zurück.
      const wege = kanaeleMitEinschubVorDerReihe(dir, datei, frage, UMSORTIERT);
      const antwort = await schreibe(wege, NUR_RUMPF);
      expect(antwort).toMatchObject(ausgang);
      // Der Vorlauf hatte keinen Anlass zu fragen, und die Reihe fragt nie.
      expect(fragen).toEqual([]);
      expect(lies(datei)).toBe(UMSORTIERT);
      expect(belegeIn(datei)).toEqual([]);
    },
  );

  it.each(WEGE)(
    '%s: bleibt die Definition auch gegen den vorgefundenen Stand unverändert, wird geschrieben',
    async (_name, schreibe) => {
      const { dir, datei } = tabellenDatei();
      const { fragen, frage } = fenster(KNOPF_NUR_TEXT);
      const wege = kanaeleMitEinschubVorDerReihe(dir, datei, frage, FREMD_ALTE_DEFINITION);
      const antwort = await schreibe(wege, NUR_RUMPF);
      expect(antwort).toMatchObject({ ok: true });
      expect(fragen).toEqual([]);
      expect(lies(datei)).toBe(NUR_RUMPF);
      // Die Definition hat sich nicht geändert: kein Beleg.
      expect(belegeIn(datei)).toEqual([]);
    },
  );
});

describe('Befund 1: Speichern unter auf die Kopf-Datei eines geteilten Dokuments', () => {
  // Eine Kopf-Datei mit Zuordnungs-Zeile und ein Folgeteil daneben. Der
  // zusammengesetzte Stand des Dokuments ist ein anderer Text als der Inhalt der
  // Kopf-Datei; genau daran hing der Befund.
  function geteilteTabelle() {
    const kopf = writePartLine(TABELLE, { index: 1, base: 'Library' });
    expect(kopf.ok).toBe(true);
    const { dir, datei } = tabellenDatei(kopf.text);
    const folge = writePartLine('Fortsetzung im Folgeteil.\n', { index: 2, base: 'Library' });
    expect(folge.ok).toBe(true);
    const folgeteil = path.join(dir, `${buildPartBasename('Library', 2)}.md`);
    fs.writeFileSync(folgeteil, folge.text, 'utf8');
    return { dir, datei, kopfText: kopf.text, folgeteil, folgeText: folge.text };
  }

  it.each([
    ['mit Rückfrage (Felder umsortiert)', UMSORTIERT, 1],
    ['ohne Fenster (Beschriftung geändert)', TABELLE.replace('label: Title', 'label: Titel'), 0],
  ])(
    'schreibt eine geänderte Definition %s, statt im Zusammenstoß zu enden',
    async (_name, neueTabelle, zahlDerFragen) => {
      const { dir, datei, kopfText, folgeteil, folgeText } = geteilteTabelle();
      // Voraussetzung des Falls: Zusammengesetzt gelesen ist das Dokument ein
      // anderer Text als die Kopf-Datei allein.
      const zusammengesetzt = await readStateForSave(datei);
      expect(zusammengesetzt).toMatchObject({ ok: true, geteilt: true });
      expect(zusammengesetzt.text).not.toBe(kopfText);

      const neu = writePartLine(neueTabelle, { index: 1, base: 'Library' });
      expect(neu.ok).toBe(true);
      const { fragen, frage } = fenster(KNOPF_NUR_TEXT);
      const antwort = await kanaele(dir, datei, frage).speichereUnter(neu.text);

      expect(antwort).toMatchObject({ ok: true, path: datei });
      expect(fragen).toHaveLength(zahlDerFragen);
      // 4T-003181 (Bündel 3E-000492): Ist das Ziel eine Datei desselben
      // geteilten Dokuments, läuft «Speichern unter» als Speichern dieses
      // Dokuments, samt Zerlegung. Der Text des Reiters ist danach der
      // zusammengesetzte Stand des Dokuments; der Folgeteil bleibt sein Teil.
      const danach = await readStateForSave(datei);
      expect(danach).toMatchObject({ ok: true, geteilt: true, text: neu.text });
      expect(lies(folgeteil)).toMatch(/^---\ndoc-part: v1\|2\|Library\n/);
      expect(lies(folgeteil)).not.toBe(folgeText);
      expect(belegeIn(datei)).toHaveLength(1);
    },
  );
});
