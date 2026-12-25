// 4T-003401 (Nachtrag Fehler-Release 2, Antwort 199 der Steuerung vom
// 2026-12-23 auf Frage 52 von SC-028 A): Ein Fenster zeigt Bereich A und hält
// ein Dokument aus einem Unterordner eines anderen offenen Bereichs B. Legt der
// Anwender dort eine Datei mit Tabellen-Definition ab, galt als Wurzel der
// Prüfung der Ordner des Dokuments (`ort.wurzel`). `wirksameBereichsWurzel`
// weicht nur einem offenen Bereich INNERHALB dieser Wurzel, nie dem
// umgebenden B; die Sicht dieses Ordners kennt den Steckbrief von B nicht, die
// Prüfung fand keine Rolle, und die Datei entstand ohne «Definition ändern».
// Seither gilt der innerste offene Bereich, der das Ziel enthält, sonst die
// Wurzel des Ablage-Orts, und das Einlesen wird an derselben Wurzel
// angestoßen.
//
// Geprüft am echten Handler mit dem echten Schutz der Definition samt Umschlag
// wie in der Verdrahtung (`app/wiring.js`) und echter Rechte-Auflösung über
// einer Sicht von der Platte JE WURZEL: Der Steckbrief zählt nur, wenn er unter
// der Wurzel liegt, für die die Sicht gebaut ist. Nachgebildet ist allein der
// Index, mit der Wurzel-Bestimmung aus `index/store.js` (`resolveRootInfo`),
// Muster `neue-definition-index-anstoss.test.js`. max hat die Vorgabe-Rolle
// ohne «Definition ändern», vera hat sie an allen Tabellen
// (`eingriffs-schutz-helfer.js`).
import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { aufraeumen, bereich, sichtVon, tDe } from './eingriffs-schutz-helfer.js';

const require = createRequire(import.meta.url);
const { registerAttachmentsIpc } = require('../../src/main/ipc/attachments.js');
const {
  erzeugeDefinitionsSchutz,
  mitBereichsWurzel,
} = require('../../src/main/database/definitions-schutz.js');
const {
  erzeugeEingriffsSchutz,
  eingriffMitWurzel,
} = require('../../src/main/database/eingriffs-schutz.js');
const { rechteZumSchreiben } = require('../../src/main/database/table-catalog.js');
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

// Index der Nachbildung: Die offenen Bereiche sind eingelesen; ein Anstoß an
// einer anderen Wurzel liest sie sofort ein, wie der Index des Ordners, in dem
// ein Dokument liegt.
function index(offen) {
  const tafel = new Set(offen.map((w) => path.resolve(w)));
  const anstoesse = [];
  const backlinks = {
    ensureIndexForDemand(filePath, ownerKey, areaRoot) {
      if ((!filePath && !areaRoot) || !ownerKey) return;
      const { root } = resolveRootInfo(filePath, areaRoot);
      anstoesse.push(root);
      tafel.add(root);
    },
  };
  const bereit = (root) => !!root && tafel.has(path.resolve(root));
  const tabellenSicht = (pfad, wurzel) => {
    const { root } = resolveRootInfo(pfad, wurzel);
    return bereit(root)
      ? { status: 'ready', meta: { wurzel: root } }
      : { status: 'unavailable', meta: null };
  };
  return { backlinks, anstoesse, tabellenSicht, bereit };
}

// Das Fenster zeigt `fensterWurzel`; offen sind `offen`.
function ablegeKanal({ fensterWurzel, offen, benutzer }) {
  const idx = index(offen);
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: (w) =>
      idx.bereit(w) ? { status: 'ready', sicht: sichtVon(w) } : { status: 'unavailable' },
    fsp: fs.promises,
    herkunft: () => ({ benutzer, rechner: 'pc' }),
  });
  const schutz = erzeugeDefinitionsSchutz({
    tabellenSicht: idx.tabellenSicht,
    rechteFuer,
    erweiterungAktiv: () => true,
  });
  const handlers = new Map();
  registerAttachmentsIpc((k, fn) => handlers.set(k, fn), {
    dialog: {},
    shell: {},
    senderWindow: () => ({ id: 7 }),
    areaOfWindow: () => ({ rootPath: fensterWurzel, name: 'A' }),
    tForWindow: (_w, k) => tDe(k),
    getStore: () => null,
    isMarkdownPath: (p) => /\.md$/i.test(p),
    appRegistry: { areaRoots: () => offen },
    definitionsSchutz: mitBereichsWurzel(schutz, () => offen),
    backlinks: idx.backlinks,
    resolveAttachmentsConfig: async () => ({ form: 'neben' }),
    bereinigterQuellName: (name) => name,
    checkTarget: async () => null,
  });
  const ablegen = (dokumentPfad, name) =>
    handlers.get('attachment:store')(
      { sender: { id: 7 } },
      { dokumentPfad, daten: new Uint8Array(Buffer.from(TABELLE, 'utf8')), name, endung: 'md' },
    );
  return { ablegen, idx };
}

// Bereich B mit Datenbank (Steckbrief in B/DB) und Bereich A daneben.
function lage() {
  const b = bereich();
  const fensterWurzel = path.join(b.dir, 'A');
  fs.mkdirSync(fensterWurzel, { recursive: true });
  return { b, fensterWurzel, offen: [fensterWurzel, b.wurzel] };
}

// Speichern und Umbenennen fragen den Schutz mit dem Bereich des Fensters
// (`files-speichern.js`, `ipc/rename.js`). Der offene Reiter des Dokuments hat
// den Index an dessen Ordner angefordert; die Sicht dort kennt den Steckbrief
// von B nicht. Wie verdrahtet umschlossen (`app/wiring.js`).
//
// 4T-003401 (Antwort 209): `nichtBereit` nimmt offene Bereiche aus, deren Index
// noch nicht bereit ist; `spaeter` macht einen davon nach `nach` Anfragen
// bereit, wie ein Einlesen, das während des Wartens fertig wird.
function schutzWieVerdrahtet({
  offen,
  bereit = [],
  benutzer,
  nichtBereit = [],
  spaeter = null,
  fristMs = 50,
}) {
  const aus = new Set(nichtBereit.map((w) => path.resolve(w)));
  const tafel = new Set(
    [...offen, ...bereit].map((w) => path.resolve(w)).filter((w) => !aus.has(w)),
  );
  const anfragen = new Map();
  const istBereit = (root) => {
    if (!root) return false;
    const r = path.resolve(root);
    anfragen.set(r, (anfragen.get(r) || 0) + 1);
    if (spaeter && r === path.resolve(spaeter.wurzel) && anfragen.get(r) > spaeter.nach) {
      tafel.add(r);
    }
    return tafel.has(r);
  };
  const sichtAn = (pfad, wurzel) => resolveRootInfo(pfad, wurzel).root;
  const rechteFuer = erzeugeRechteFuer({
    tabellenSicht: (w) =>
      istBereit(w) ? { status: 'ready', sicht: sichtVon(w) } : { status: 'unavailable' },
    fsp: fs.promises,
    herkunft: () => ({ benutzer, rechner: 'pc' }),
  });
  const definition = erzeugeDefinitionsSchutz({
    tabellenSicht: (pfad, wurzel) => {
      const root = sichtAn(pfad, wurzel);
      return istBereit(root)
        ? { status: 'ready', meta: { wurzel: root } }
        : { status: 'unavailable', meta: null };
    },
    rechteFuer,
    erweiterungAktiv: () => true,
  });
  const eingriff = erzeugeEingriffsSchutz({
    tabellenSicht: (pfad, wurzel) => {
      const root = sichtAn(pfad, wurzel);
      return istBereit(root)
        ? { status: 'ready', meta: { wurzel: root }, sicht: sichtVon(root) }
        : { status: 'unavailable', meta: null, sicht: null };
    },
    rechteDerSicht: (sicht, { zusatzNamen = [] } = {}) =>
      rechteZumSchreiben({
        sicht,
        fsp: fs.promises,
        zusatzNamen,
        herkunft: () => ({ benutzer, rechner: 'pc' }),
      }),
    erweiterungAktiv: () => true,
  });
  return {
    definition: mitBereichsWurzel(definition, () => offen, { fristMs }),
    eingriff: eingriffMitWurzel(eingriff, () => offen, { fristMs }),
    anfragen: (w) => anfragen.get(path.resolve(w)) || 0,
  };
}

const GEAENDERT = TABELLE.replace('type: string', 'type: number');

describe('Speichern und Umbenennen in einem Unterordner eines anderen offenen Bereichs (4T-003401, Antwort 199)', () => {
  it('U5 Speichern einer geänderten Tabellen-Definition: ohne Recht abgewiesen, mit Recht erlaubt', async () => {
    const { b, fensterWurzel, offen } = lage();
    const datei = b.schreibe('Sub/Archiv.md', TABELLE);
    const auftrag = {
      pfad: datei,
      bereichsWurzel: fensterWurzel,
      alterText: TABELLE,
      neuerText: GEAENDERT,
    };
    const max = schutzWieVerdrahtet({ offen, bereit: [b.abs('Sub')], benutzer: 'max' });
    expect(await max.definition(auftrag)).toMatchObject({
      abgewiesen: true,
      code: 'defineNichtErlaubt',
    });
    const vera = schutzWieVerdrahtet({ offen, bereit: [b.abs('Sub')], benutzer: 'vera' });
    expect(await vera.definition(auftrag)).toMatchObject({ abgewiesen: false });
  });

  it('U6 Umbenennen einer Tabellen-Datei: ohne Recht abgewiesen, mit Recht erlaubt', async () => {
    const { b, fensterWurzel, offen } = lage();
    const datei = b.schreibe('Sub/Archiv.md', TABELLE);
    const auftrag = { pfad: datei, bereichsWurzel: fensterWurzel };
    const max = schutzWieVerdrahtet({ offen, bereit: [b.abs('Sub')], benutzer: 'max' });
    expect(await max.eingriff.pruefeDatei(auftrag)).toMatchObject({ abgewiesen: true });
    const vera = schutzWieVerdrahtet({ offen, bereit: [b.abs('Sub')], benutzer: 'vera' });
    expect(await vera.eingriff.pruefeDatei(auftrag)).toMatchObject({ abgewiesen: false });
  });
});

describe('Ablegen in einen Unterordner eines anderen offenen Bereichs (4T-003401, Antwort 199)', () => {
  it('U1 ohne «Definition ändern»: abgewiesen, keine Datei, geprüft an der Wurzel von B', async () => {
    const { b, fensterWurzel, offen } = lage();
    const { ablegen, idx } = ablegeKanal({ fensterWurzel, offen, benutzer: 'max' });
    const r = await ablegen(b.abs('Sub/Seite.md'), 'Abgelegt.md');
    expect(r).toMatchObject({ ok: false, error: 'databaseDefine' });
    expect(b.da('Sub/Abgelegt.md')).toBe(false);
    // Kein Einlesen am Ordner des Dokuments: Angestoßen wird, wenn überhaupt,
    // an der Wurzel von B.
    for (const root of idx.anstoesse) expect(root).toBe(path.resolve(b.wurzel));
  });

  it('U2 mit «Definition ändern»: die Datei entsteht', async () => {
    const { b, fensterWurzel, offen } = lage();
    const { ablegen } = ablegeKanal({ fensterWurzel, offen, benutzer: 'vera' });
    expect(await ablegen(b.abs('Sub/Seite.md'), 'Abgelegt.md')).toMatchObject({ ok: true });
    expect(b.da('Sub/Abgelegt.md')).toBe(true);
  });

  it('U3 Dokument in der Wurzel von B: ohne Recht abgewiesen, mit Recht entsteht die Datei', async () => {
    const { b, fensterWurzel, offen } = lage();
    const max = ablegeKanal({ fensterWurzel, offen, benutzer: 'max' });
    expect(await max.ablegen(b.abs('Notiz.md'), 'Abgelegt.md')).toMatchObject({
      ok: false,
      error: 'databaseDefine',
    });
    expect(b.da('Abgelegt.md')).toBe(false);
    const vera = ablegeKanal({ fensterWurzel, offen, benutzer: 'vera' });
    expect(await vera.ablegen(b.abs('Notiz.md'), 'Abgelegt.md')).toMatchObject({ ok: true });
    expect(b.da('Abgelegt.md')).toBe(true);
  });

  it('U4 Dokument in keinem offenen Bereich: geprüft an der Wurzel des Ablage-Orts', async () => {
    // Bereich B ist nicht offen; sein Steckbrief gilt für ein Dokument in
    // seinem Unterordner deshalb nicht, wie vor der Behebung.
    const { b, fensterWurzel } = lage();
    const { ablegen, idx } = ablegeKanal({
      fensterWurzel,
      offen: [fensterWurzel],
      benutzer: 'max',
    });
    expect(await ablegen(b.abs('Sub/Seite.md'), 'Abgelegt.md')).toMatchObject({ ok: true });
    expect(b.da('Sub/Abgelegt.md')).toBe(true);
    expect(idx.anstoesse).toEqual([path.resolve(b.abs('Sub'))]);
  });
});

// 4T-003401 (Antwort 209 der Steuerung vom 2026-12-23, Punkt 1): nicht zu
// streng werden. Je Fall für Speichern (Schutz der Definition) und Umbenennen
// (Eingriffs-Schutz), beide wie verdrahtet umschlossen; das Fenster zeigt
// jeweils einen anderen Bereich als den der Datei.
const WEGE = [
  [
    'Speichern',
    (s, pfad, bereichsWurzel) =>
      s.definition({ pfad, bereichsWurzel, alterText: TABELLE, neuerText: GEAENDERT }),
  ],
  ['Umbenennen', (s, pfad, bereichsWurzel) => s.eingriff.pruefeDatei({ pfad, bereichsWurzel })],
];

// Bereich A mit eigener Datenbank: vera ist dort Leserin ohne «Definition ändern».
const STECKBRIEF_A = [
  '---',
  'db-database:',
  '  name: Akten',
  '  roles:',
  '    leser:',
  '      Akten: [update]',
  '  defaultRole: leser',
  '  users:',
  '    vera: leser',
  '---',
  '',
  '# Akten Database',
  '',
].join('\n');
const AKTEN = TABELLE.replace(/Archiv/g, 'Akten');

describe.each(WEGE)('%s: nicht strenger als bisher (4T-003401, Antwort 209)', (_name, frage) => {
  it('V1 Index von B noch nicht fertig: es wird erneut gefragt, dann gilt B', async () => {
    const { b, fensterWurzel, offen } = lage();
    const datei = b.schreibe('Sub/Archiv.md', TABELLE);
    const spaeter = { wurzel: b.wurzel, nach: 3 };
    const max = schutzWieVerdrahtet({
      offen,
      bereit: [b.abs('Sub')],
      benutzer: 'max',
      nichtBereit: [b.wurzel],
      spaeter,
      fristMs: 2000,
    });
    expect(await frage(max, datei, fensterWurzel)).toMatchObject({
      abgewiesen: true,
      code: 'defineNichtErlaubt',
    });
    expect(max.anfragen(b.wurzel)).toBeGreaterThan(spaeter.nach);
    const vera = schutzWieVerdrahtet({
      offen,
      bereit: [b.abs('Sub')],
      benutzer: 'vera',
      nichtBereit: [b.wurzel],
      spaeter: { ...spaeter },
      fristMs: 2000,
    });
    expect(await frage(vera, datei, fensterWurzel)).toMatchObject({ abgewiesen: false });
  });

  it('V2 Index von B bleibt aus: kein «Rechte nicht bestimmbar», es gilt die bisherige Regel', async () => {
    const { b, fensterWurzel, offen } = lage();
    const datei = b.schreibe('Sub/Archiv.md', TABELLE);
    const max = schutzWieVerdrahtet({
      offen,
      bereit: [b.abs('Sub')],
      benutzer: 'max',
      nichtBereit: [b.wurzel],
    });
    const urteil = await frage(max, datei, fensterWurzel);
    expect(urteil).toMatchObject({ abgewiesen: false });
    expect(urteil.code).not.toBe('defineRechteNichtBestimmbar');
  });

  it('V3 Rolle mit Erlaubnis in B, ohne in A: erlaubt; in A selbst abgewiesen', async () => {
    const { b, fensterWurzel, offen } = lage();
    const datei = b.schreibe('Sub/Archiv.md', TABELLE);
    fs.mkdirSync(path.join(fensterWurzel, 'DB'), { recursive: true });
    fs.writeFileSync(path.join(fensterWurzel, 'DB', 'Akten Database.md'), STECKBRIEF_A, 'utf8');
    const akten = path.join(fensterWurzel, 'DB', 'Akten.md');
    fs.writeFileSync(akten, AKTEN, 'utf8');
    const vera = schutzWieVerdrahtet({ offen, bereit: [b.abs('Sub')], benutzer: 'vera' });
    expect(await frage(vera, datei, fensterWurzel)).toMatchObject({ abgewiesen: false });
    // Gegenprobe: Die Rolle in A erlaubt es wirklich nicht.
    expect(await frage(vera, akten, fensterWurzel)).toMatchObject({ abgewiesen: true });
  });

  it('V4 B ohne Steckbrief und Rollen: keine Abweisung', async () => {
    const b = bereich({ mitDatenbank: false });
    const fensterWurzel = path.join(b.dir, 'A');
    fs.mkdirSync(fensterWurzel, { recursive: true });
    const offen = [fensterWurzel, b.wurzel];
    const datei = b.schreibe('Sub/Archiv.md', TABELLE);
    const max = schutzWieVerdrahtet({ offen, bereit: [b.abs('Sub')], benutzer: 'max' });
    expect(await frage(max, datei, fensterWurzel)).toMatchObject({ abgewiesen: false });
  });

  it('V5 ineinander liegende offene Bereiche: der innerste gilt', async () => {
    const { b } = lage();
    const datei = b.schreibe('Sub/Archiv.md', TABELLE);
    // B liegt in einem offenen äußeren Bereich, das Fenster zeigt den äußeren.
    const aussen = schutzWieVerdrahtet({ offen: [b.dir, b.wurzel], benutzer: 'max' });
    expect(await frage(aussen, datei, b.dir)).toMatchObject({ abgewiesen: true });
    // Ein offener Bereich liegt in B, das Fenster zeigt ihn.
    const innen = b.abs('Innen');
    fs.mkdirSync(innen, { recursive: true });
    const inB = schutzWieVerdrahtet({ offen: [innen, b.wurzel], benutzer: 'max' });
    expect(await frage(inB, datei, innen)).toMatchObject({ abgewiesen: true });
    // Liegt die Datei im inneren Bereich ohne Steckbrief, gilt er.
    const imInnen = b.schreibe('Innen/Archiv.md', TABELLE);
    expect(await frage(inB, imInnen, b.wurzel)).toMatchObject({ abgewiesen: false });
  });

  it('V6 Datei in keinem offenen Bereich: unverändert', async () => {
    const { b, fensterWurzel } = lage();
    const datei = b.schreibe('Sub/Archiv.md', TABELLE);
    const max = schutzWieVerdrahtet({
      offen: [fensterWurzel],
      bereit: [b.abs('Sub')],
      benutzer: 'max',
    });
    expect(await frage(max, datei, fensterWurzel)).toMatchObject({ abgewiesen: false });
  });
});
