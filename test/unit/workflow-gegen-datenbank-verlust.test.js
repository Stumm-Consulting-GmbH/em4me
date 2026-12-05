// 4T-002868 (Epic 3E-000451, Story 4S-001262): Verlust-Fall V1, der Workflow
// gegen die Datenbank. Ein Workflow-Text-Befehl auf der Platte (Weg W4,
// `schreibeBearbeitung` in src/main/workflows/workflow-platten-schreibweg.js)
// liest eine Tabellen-Datei und bearbeitet sie im Text. Bevor er schreibt,
// legt ein Datenbank-Auftrag derselben Instanz (Weg W13, `fuehreAuftragAus` in
// src/main/database/record-auftrag.js) einen zweiten Datensatz an. Danach
// schreibt der Workflow seinen alten Stand samt Bearbeitung zurück: Der
// Datensatz ist aus der Tabellen-Datei verschwunden, und das
// Änderungs-Protokoll belegt ihn trotzdem (Konzept
// Projektmanagement/Dokumentation/Konzepte/Schreib-Reihenfolge-je-Datei.md,
// Kapitel 4, Wege W4 und W13).
//
// **Bis 4T-002874 stand die Aussage über den Verlust unter `it.fails`,** weil
// der Verlust eintrat. Mit 4T-002874 ist `.fails` entfernt; was der Fall jetzt
// festhält, sagt der nächste Absatz.
//
// **Stand nach 4T-002874** (2026-11-27): Beide Wege schreiben in der Reihe je
// Datei. Der Datenbank-Auftrag liest die Tabelle in seiner Vorbereitung
// außerhalb des Platzes und wartet dann in der Reihe (`inFristFertig` falsch),
// bis der Workflow geschrieben hat. Im Platz findet sein Vergleich die
// Text-Bearbeitung als fremde Änderung vor, und er wird VOR der Marke
// abgewiesen (`auftragSchreibenFehlgeschlagen`, Grund `conflict`), wie bei
// jeder Abweichung zwischen Lesen und Schreiben. Verloren geht nichts: Die
// Text-Bearbeitung steht in der Datei, der Datensatz ist nirgends angelegt, und
// kein Beleg nennt ihn. Der Anwender löst die Datenbank-Aktion erneut aus.
// Dass dabei beide Änderungen in der Datei stehen, verlangt der Fall nicht:
// Ein stiller Neubeginn des Auftrags nach dem Zusammenstoß ist verworfen, der
// Zusammenstoß gilt als Ergebnis wie bei jeder anderen fremden Änderung
// (4T-002874, Option (a) der Frage 2 von SC-027 C an die Steuerung vom
// 2026-11-27; AK3 dort entsprechend gefasst).
//
// **Auflage der Steuerung:** Eine Prüfung unter `.fails` ist auch grün, wenn sie
// aus einem fremden Grund scheitert. Deshalb hält ein gewöhnlicher, grüner Fall
// die Vorbereitung fest: Die Datei steht, beide Vorgänge laufen ohne Fehler
// durch, und der Einschub hat zwischen Lesen und Schreiben stattgefunden.
//
// **Einschub ohne Modul-Attrappe** über die Naht `resolveHistoryFor` des
// Workflow-Wegs, die nach dem Lesen und vor dem Schreiben gerufen wird. Der
// eingeschobene Auftrag wird mit `AsyncResource.bind` im äußeren Kontext der
// Prüfung gestartet, damit er nach dem Anschluss an die Reihe je Datei
// (4T-002871) nicht als Wiedereintritt des unterbrochenen Weges gilt. Die Naht
// wartet nur, bis er fertig ist oder eine kurze Frist abläuft: Seit 4T-002874
// wartet er in der Reihe, die Frist läuft ab, und der Workflow schreibt zu Ende.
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
const { belegeDesDatensatzes } = require('../../src/main/database/change-log.js');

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

const NEUER_DATENSATZ = 'r-00002';

const lies = (pfad) => fs.readFileSync(pfad, 'utf8');

function bereich() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'em4me-wf-db-verlust-'));
  tmpDirs.push(wurzel);
  const kunden = path.join(wurzel, 'Kunden.md');
  fs.writeFileSync(kunden, KUNDEN, 'utf8');
  return { wurzel, kunden };
}

// Die echte Schreib-Schnittstelle der Datenbank mit echter Sperr-Verwaltung,
// Klammer und Wiederanlauf (Muster `schnittstelle` in
// test/unit/db-record-auftrag-lauf-marke.test.js).
function schnittstelle() {
  const sperrVerwaltung = erzeugeSperrVerwaltung(KONFIG);
  verwaltungen.push(sperrVerwaltung);
  const absichtsProtokoll = erzeugeAbsichtsProtokoll({ sperrVerwaltung, ...KONFIG });
  return erzeugeSchreibSchnittstelle({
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
}

const frist = (ms) => new Promise((fertig) => setTimeout(() => fertig('frist'), ms));

/**
 * Führt den Fall V1 vor: Der Workflow liest, in seiner Naht legt die Datenbank
 * einen Datensatz an, dann schreibt der Workflow.
 *
 * @returns {Promise<object>} Ergebnisse beider Vorgänge und Beobachtungen der Naht.
 */
async function fuehreV1Vor() {
  const b = bereich();
  const db = schnittstelle();
  const beobachtet = { nahtAufrufe: 0, einschubGestartet: false, inFristFertig: null };

  // Im äußeren Kontext gebunden, nicht in dem des unterbrochenen Weges.
  let einschub = null;
  const starteEinschub = AsyncResource.bind(() =>
    db.fuehreAuftragAus(b.wurzel, {
      anweisungen: [{ tabelle: 'Kunden.md', art: 'create', werte: { Name: 'Bert', Ort: 'Bern' } }],
    }),
  );

  const weg = createPlattenSchreibweg({
    resolveHistoryFor: async () => {
      beobachtet.nahtAufrufe += 1;
      if (einschub === null) {
        einschub = starteEinschub();
        beobachtet.einschubGestartet = true;
        const erster = await Promise.race([
          einschub.then(() => 'fertig'),
          frist(EINSCHUB_FRIST_MS),
        ]);
        beobachtet.inFristFertig = erster === 'fertig';
      }
      return { effective: false };
    },
    recordMddOnSave: async () => {},
  });

  const workflow = await weg.schreibeBearbeitung(
    { owner: {}, root: b.wurzel },
    { abs: b.kunden, rel: 'Kunden.md' },
    { op: 'replace', search: NOTIZ_ALT, replacement: NOTIZ_NEU },
  );
  // Erst nach dem Workflow ganz abgewartet: Nach dem Anschluss an die Reihe
  // läuft der Auftrag erst hier zu Ende.
  const auftrag = einschub === null ? null : await einschub;
  return { ...b, workflow, auftrag, beobachtet, inhalt: lies(b.kunden) };
}

// --- V1 ----------------------------------------------------------------------------------

describe('Verlust-Fall V1: Workflow gegen Datenbank-Auftrag auf derselben Tabellen-Datei (4T-002868, AK1)', () => {
  it('Vorbereitung: Datei steht, der Workflow schreibt ohne Fehler, der Einschub liegt zwischen Lesen und Schreiben', async () => {
    const v = await fuehreV1Vor();

    expect(fs.existsSync(v.kunden)).toBe(true);
    // Stand nach 4T-002874 (Kopf): Der Workflow schreibt, der Auftrag wartete
    // in der Reihe und wird mit der fremden Änderung abgewiesen.
    expect(v.workflow).toEqual({
      ok: true,
      effect: { kind: 'edited', paths: [v.kunden], via: 'disk' },
    });
    expect(v.auftrag).toMatchObject({ ok: false, code: 'auftragSchreibenFehlgeschlagen' });
    // Die Naht lag nach dem Lesen und vor dem Schreiben, genau einmal, und
    // dort wurde der Auftrag gestartet.
    expect(v.beobachtet.nahtAufrufe).toBe(1);
    expect(v.beobachtet.einschubGestartet).toBe(true);
  });

  it('Stand nach 4T-002874: der Auftrag wartet in der Reihe und wird mit der fremden Änderung abgewiesen, verloren geht nichts', async () => {
    // Bis 4T-002873 fehlte hier der Datensatz in der Datei, obwohl das
    // Änderungs-Protokoll ihn belegte; nach 4T-002873 meldete der Workflow den
    // Zusammenstoß und schrieb nicht.
    const v = await fuehreV1Vor();

    expect(v.beobachtet.inFristFertig).toBe(false);
    expect(v.auftrag.lagen[0]).toMatchObject({ datei: v.kunden, grund: 'conflict' });
    expect(v.inhalt).toContain(NOTIZ_NEU);
    expect(v.inhalt).not.toContain(`id="${NEUER_DATENSATZ}"`);
    // Kein Beleg ohne Datensatz: Abgewiesen wurde vor der Marke.
    const beleg = await belegeDesDatensatzes(v.kunden, NEUER_DATENSATZ);
    expect(beleg.ok ? beleg.belege : []).toEqual([]);
  });
});
