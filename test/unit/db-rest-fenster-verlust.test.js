// 4T-002868 (Epic 3E-000451, Story 4S-001262): Verlust-Fall V6, das
// Rest-Fenster der Datenbank. Ein Datenbank-Auftrag (Weg W13, `fuehreAuftragAus`
// in src/main/database/record-auftrag.js über `fuehreAuftragDurch` in
// src/main/database/intent-log.js) vergleicht die Zieldateien nach den
// Schattenkopien und setzt danach die Marke. Ändert ein anderer Schreibweg
// derselben Instanz die Tabellen-Datei NACH diesem Vergleich und VOR dem
// Umbenennen, überschreibt die Umbenennung diese Änderung still (Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 2, Absatz «Zusammenwirken», und Kapitel 4, Weg W13). Als anderer
// Schreibweg dient der Workflow-Text-Befehl auf der Platte (Weg W4,
// `schreibeBearbeitung` in src/main/workflows/workflow-platten-schreibweg.js).
//
// **Das Fenster ist seit 4T-002874 geschlossen.** Bis dahin stand die Aussage
// über den Verlust unter `it.fails`, weil der Verlust eintrat. Seit der
// Datenbank-Auftrag Schattenkopien, Vergleich, Marke und Umbenennen im Platz
// der Reihe je Datei über alle seine Dateien fährt, wartet der Workflow in der
// Reihe, bis umbenannt ist, und schreibt danach auf dem frischen Stand; die
// Aussage ist eine gewöhnliche Prüfung. Ein gewöhnlicher Fall hält weiterhin
// die Vorbereitung fest: Die Datei steht, beide Vorgänge laufen ohne Fehler
// durch, und der Einschub hat nach der Marke stattgefunden.
//
// **Einschub ohne Modul-Attrappe** über die Naht `benenneUm` der Klammer, die
// erst nach Vergleich und Marke gerufen wird; umhüllt wie in `aufbau()` in
// test/unit/db-intent-log.test.js, die Umhüllung ruft danach den echten Weg.
// Der eingeschobene Workflow wird mit `AsyncResource.bind` im äußeren Kontext
// der Prüfung gestartet, damit er nach dem Anschluss an die Reihe je Datei
// (4T-002871) nicht als Wiedereintritt des Auftrags gilt. Die Naht wartet nur,
// bis er fertig ist oder eine kurze Frist abläuft. Vor 4T-002874 lief er darin
// durch; seither wartet er in der Reihe, die Frist läuft ab (`inFristFertig`
// ist `false`), der Auftrag benennt um, und danach schreibt der Workflow auf
// dem frischen Stand. Abgewartet wird der Workflow erst nach dem Auftrag, nie
// in der Naht, denn dort wartete der Auftrag im eigenen Platz auf ihn.
//
// Das Gegenstück, ein Einschub VOR dem Vergleich, der abgewiesen wird, steht
// als AK7 in test/unit/db-intent-log.test.js und wird hier nicht doppelt geführt.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AsyncResource } from 'node:async_hooks';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const selbstSchreib = require('../../src/main/documents/self-write.js');
const {
  createPlattenSchreibweg,
} = require('../../src/main/workflows/workflow-platten-schreibweg.js');
const { erzeugeSchreibSchnittstelle } = require('../../src/main/database/record-auftrag.js');
const { erzeugeSperrVerwaltung } = require('../../src/main/database/lock-lifecycle.js');
const { erzeugeAbsichtsProtokoll } = require('../../src/main/database/intent-log.js');
const { erzeugeWiederanlauf } = require('../../src/main/database/intent-recovery.js');
const { benenneUmMitWiederholung } = require('../../src/main/documents/atomic-write.js');

// --- Aufbau ------------------------------------------------------------------------------

let tmpDirs = [];
let verwaltungen = [];

afterEach(async () => {
  selbstSchreib._laufLeeren();
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows-Handle noch gesperrt: Temp-Rest ist unkritisch.
    }
  }
  tmpDirs = [];
});

const ZEITPUNKT = '2026-11-26T08:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-027' };
const KONFIG = { leseKonfig: async () => undefined };

// Wie lange die Naht höchstens auf den eingeschobenen Vorgang wartet.
const EINSCHUB_FRIST_MS = 300;

// Die Zeile, die der Workflow im Text bearbeitet; sie liegt außerhalb der
// Datensätze, damit die Bearbeitung keinen Datensatz berührt.
const NOTIZ_ALT = 'Kundenliste.';
const NOTIZ_NEU = 'Kundenliste, vom Workflow ergänzt.';

// Eine Tabellen-Datei mit dem Datensatz «Anna» (Aufbau wie `tabelle` in
// test/unit/db-intent-log.test.js, dazu eine Text-Zeile vor den Datensätzen).
const KUNDEN = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Name',
  '    - name: Ort',
  '  lastId: 1',
  '---',
  '',
  NOTIZ_ALT,
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Anna',
  '| Basel',
  '```',
  '',
].join('\n');

// Die Änderung des Auftrags: Anna zieht von Basel nach Chur.
const ANNA_NACH_CHUR = {
  tabelle: 'Kunden.md',
  art: 'update',
  id: 'r-00001',
  erwartet: { Name: 'Anna', Ort: 'Basel' },
  werte: { Ort: 'Chur' },
};

const lies = (pfad) => fs.readFileSync(pfad, 'utf8');

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-db-rest-fenster-'));
  tmpDirs.push(wurzel);
  const kunden = path.join(wurzel, 'Kunden.md');
  fs.writeFileSync(kunden, KUNDEN, 'utf8');
  return { wurzel, kunden };
}

const frist = (ms) => new Promise((fertig) => setTimeout(() => fertig('frist'), ms));

/**
 * Führt den Fall V6 vor: Der Auftrag vergleicht und setzt die Marke, in der
 * Naht `benenneUm` schreibt der Workflow, dann benennt der Auftrag um.
 *
 * @returns {Promise<object>} Ergebnisse beider Vorgänge und Beobachtungen der Naht.
 */
async function fuehreV6Vor() {
  const b = bereich();
  const beobachtet = {
    nahtAufrufe: 0,
    einschubGestartet: false,
    inFristFertig: null,
    zielBeimEinschub: null,
  };

  // Der Workflow-Weg als anderer Schreibweg derselben Instanz.
  const workflowWeg = createPlattenSchreibweg({
    resolveHistoryFor: async () => ({ effective: false }),
    recordMddOnSave: async () => {},
  });
  // Im äußeren Kontext gebunden, nicht in dem des unterbrochenen Auftrags.
  let einschub = null;
  const starteEinschub = AsyncResource.bind(() =>
    workflowWeg.schreibeBearbeitung(
      { owner: {}, root: b.wurzel },
      { abs: b.kunden, rel: 'Kunden.md' },
      { op: 'replace', search: NOTIZ_ALT, replacement: NOTIZ_NEU },
    ),
  );

  // Die Naht `benenneUm`, umhüllt: beim ersten Aufruf der Einschub, danach
  // immer der echte Weg.
  const benenneUm = async (von, nach, opts) => {
    beobachtet.nahtAufrufe += 1;
    if (einschub === null) {
      // Die Zieldatei trägt hier noch den gelesenen Stand: Der Vergleich ist
      // gelaufen, umbenannt ist noch nichts.
      beobachtet.zielBeimEinschub = lies(nach);
      einschub = starteEinschub();
      beobachtet.einschubGestartet = true;
      const erster = await Promise.race([einschub.then(() => 'fertig'), frist(EINSCHUB_FRIST_MS)]);
      beobachtet.inFristFertig = erster === 'fertig';
    }
    await benenneUmMitWiederholung(von, nach, opts);
  };

  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG, benenneUm });
  const db = erzeugeSchreibSchnittstelle({
    sperrVerwaltung,
    absichtsProtokoll,
    wiederanlauf: erzeugeWiederanlauf({
      sperrVerwaltung,
      ...KONFIG,
      erweiterungAktiv: () => true,
      laeuft: (vorgang) => absichtsProtokoll.laeuft(vorgang),
    }),
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
  });

  const auftrag = await db.fuehreAuftragAus(b.wurzel, { anweisungen: [ANNA_NACH_CHUR] });
  // Erst nach dem Auftrag ganz abgewartet: Nach dem Anschluss an die Reihe
  // läuft der Workflow erst hier zu Ende.
  const workflow = einschub === null ? null : await einschub;
  return { ...b, auftrag, workflow, beobachtet, inhalt: lies(b.kunden) };
}

// --- V6 ----------------------------------------------------------------------------------

describe('Verlust-Fall V6: Rest-Fenster der Datenbank zwischen Vergleich und Umbenennen (4T-002868, AK2)', () => {
  it('Vorbereitung: Datei steht, beide Vorgänge laufen ohne Fehler, der Einschub liegt nach der Marke', async () => {
    const v = await fuehreV6Vor();

    expect(fs.existsSync(v.kunden)).toBe(true);
    expect(v.auftrag, JSON.stringify(v.auftrag && v.auftrag.lagen)).toMatchObject({ ok: true });
    expect(v.auftrag.dateien.map((p) => path.resolve(p))).toEqual([path.resolve(v.kunden)]);
    expect(v.workflow).toEqual({
      ok: true,
      effect: { kind: 'edited', paths: [v.kunden], via: 'disk' },
    });
    // Die Naht lag nach Vergleich und Marke, genau einmal (eine Zieldatei),
    // und dort wurde der Workflow gestartet, als die Zieldatei noch den
    // gelesenen Stand trug.
    expect(v.beobachtet.nahtAufrufe).toBe(1);
    expect(v.beobachtet.einschubGestartet).toBe(true);
    expect(v.beobachtet.zielBeimEinschub).toBe(KUNDEN);
    // Die Änderung des Auftrags ist in jedem Fall in der Datei.
    expect(v.inhalt).toContain('| Chur');
  });

  // 4T-002874: `.fails` entfernt, das Fenster ist geschlossen (Kopf-Kommentar).
  it('nach dem Auftrag stehen beide Änderungen in der Datei: die des Auftrags und die des Workflows', async () => {
    const v = await fuehreV6Vor();

    // Der Workflow wartete in der Reihe, solange der Auftrag umbenannte.
    expect(v.beobachtet.inFristFertig).toBe(false);
    expect(v.inhalt).toContain('| Chur');
    expect(v.inhalt).toContain(NOTIZ_NEU);
  });
});
