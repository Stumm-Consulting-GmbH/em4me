// 4T-003562 (Epic 3E-000161): Der Wiederanlauf eines liegengebliebenen Auftrags
// liest sein Protokoll dreimal: beim Auflisten der liegenden Protokolle, dann
// unter der Aufräum-Sperre und noch einmal, nachdem er die Sperren des Protokolls
// genommen hat. Geprüft wurden die Pfade bisher nur an der Fassung unter der
// Aufräum-Sperre, ausgeführt wird die letzte Fassung. «Erstes» und «zweites
// Lesen» heißen hier diese beiden: die geprüfte und die ausgeführte Fassung.
// Diese Prüfdatei tauscht das Protokoll zwischen ihnen aus und misst, dass jeder
// Pfad der zweiten Fassung so geprüft ist wie in der ersten: Liegt einer
// außerhalb des Bereichs, wird nichts geschrieben.
//
// **Gearbeitet wird am echten Dateisystem** in temporären Ordnern, mit echter
// Sperr-Verwaltung, echter Klammer und echter Schnittstelle (Muster
// `db-intent-recovery.test.js`). Ein **Neustart** ist eine neue Sperr-Verwaltung
// im selben Prozess.
//
// **Der Austausch** sitzt am Nehmen der Protokoll-Sperren: Dieser Aufruf liegt im
// Wiederanlauf genau zwischen den beiden Lesungen. Vor ihm ist das Protokoll das
// des Auftrags und besteht die erste Prüfung; in ihm wird die Datei neu
// geschrieben.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  WIEDERANLAUF_LAGEN as L,
  erzeugeWiederanlauf,
} from '../../src/main/database/intent-recovery.js';
import { ABSICHT_PRAEFIX, erzeugeAbsichtsProtokoll } from '../../src/main/database/intent-log.js';
import { erzeugeSchreibSchnittstelle } from '../../src/main/database/record-auftrag.js';
import { erzeugeSperrVerwaltung } from '../../src/main/database/lock-lifecycle.js';
import { belegPfadFuer, leseBelegDatei } from '../../src/main/database/change-log.js';
import { istAbsichtsSchattenkopie } from '../../src/main/documents/atomic-write.js';
import { DEFAULT_LOCK_FOLDER_NAME } from '../../src/shared/database/lock-folder-name.js';
import { setzeUhrVersatzAus } from '../uhr-versatz.js';

// Der Wiederanlauf misst das Alter von Protokollen und Sperren an ihrer
// Datei-Zeit; die verschobene Uhr des Wanduhr-Wächters erreicht das Dateisystem
// nicht (wie in `db-intent-recovery.test.js`).
setzeUhrVersatzAus('vergleicht die Uhr mit Datei-Zeiten (Alter gegen Frist)');

// Ein Absturz-Nachbau hält seinen Auftrag für immer an. Ein abgestürzter Prozess
// hält weder den Platz der Reihe je Datei noch den Griff der kurzen
// Schreib-Sperre; der Nachbau leert deshalb die Reihe, und die Prüfungen laufen
// mit der leeren Sperr-Fassung (Muster `db-intent-recovery.test.js`).
const reihe = createRequire(import.meta.url)('../../src/main/documents/schreib-reihe.js');

let tmpDirs = [];
let verwaltungen = [];

beforeEach(() => reihe.setzeSperrFassung(null));

afterEach(async () => {
  reihe._ruecksetzenFuerPruefungen();
  reihe.setzeSperrFassung(reihe.STANDARD_SPERR_FASSUNG);
  for (const v of verwaltungen) await v.gibAllesFrei();
  verwaltungen = [];
  for (const dir of tmpDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Letzter Ausweg: Temp-Rest bleibt im OS-Temp liegen; unkritisch.
    }
  }
  tmpDirs = [];
});

function ordner(vorsatz) {
  const pfad = fs.mkdtempSync(path.join(os.tmpdir(), vorsatz));
  tmpDirs.push(pfad);
  return pfad;
}

const TABELLE = 'Kunden.md';
const VORHER = [
  '---',
  'db-table:',
  '  fields:',
  '    - name: Name',
  '    - name: Ort',
  '  lastId: 1',
  '---',
  '',
  '```perspective-records',
  '|- id="r-00001"',
  '| Anna',
  '| Basel',
  '```',
  '',
].join('\n');
const AENDERUNG = {
  tabelle: TABELLE,
  art: 'update',
  id: 'r-00001',
  erwartet: { Name: 'Anna', Ort: 'Basel' },
  werte: { Ort: 'Chur' },
};
const ZEITPUNKT = '2026-12-28T08:00:00Z';
const HERKUNFT = { benutzer: 'anna', rechner: 'SC-027' };
const KONFIG = { leseKonfig: async () => undefined };

const lies = (pfad) => fs.readFileSync(pfad, 'utf8');
const sperrOrdner = (wurzel) => path.join(wurzel, DEFAULT_LOCK_FOLDER_NAME);
const protokolleIn = (wurzel) =>
  fs.readdirSync(sperrOrdner(wurzel)).filter((n) => n.startsWith(ABSICHT_PRAEFIX));
const schattenkopienIn = (wurzel) => fs.readdirSync(wurzel).filter(istAbsichtsSchattenkopie);

async function intakteBelege(tabellenPfad) {
  return (await leseBelegDatei(tabellenPfad)).belege.filter((b) => !b.beschaedigt);
}

/**
 * Ein «Prozess»: Sperr-Verwaltung, Klammer, Wiederanlauf und Schnittstelle, so
 * verdrahtet wie in `wiring.js`. Die Nähte der Klammer und des Wiederanlaufs
 * sind einzeln übersteuerbar.
 */
function prozess({ klammer, anlauf } = {}) {
  const verwaltung = erzeugeSperrVerwaltung({ ...KONFIG });
  verwaltungen.push(verwaltung);
  const protokoll = erzeugeAbsichtsProtokoll({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    ...klammer,
  });
  const wiederanlauf = erzeugeWiederanlauf({
    sperrVerwaltung: verwaltung,
    ...KONFIG,
    erweiterungAktiv: () => true,
    laeuft: (vorgang) => protokoll.laeuft(vorgang),
    herkunft: () => HERKUNFT,
    ...anlauf,
  });
  const schnittstelle = erzeugeSchreibSchnittstelle({
    sperrVerwaltung: verwaltung,
    absichtsProtokoll: protokoll,
    wiederanlauf,
    erweiterungAktiv: () => true,
    jetzt: () => ZEITPUNKT,
    herkunft: () => HERKUNFT,
    warteAbstaende: [],
  });
  return {
    verwaltung,
    wiederanlauf,
    auftrag: (wurzel, anweisungen) => schnittstelle.fuehreAuftragAus(wurzel, { anweisungen }),
  };
}

/**
 * Ein Auftrag über eine Tabelle, angehalten am Umbenennen, also nach der Marke:
 * Das Protokoll liegt vollständig, die Schattenkopie liegt neben der Tabelle,
 * die Tabelle trägt noch den alten Stand, und kein Beleg ist angefügt.
 */
async function liegenderAuftrag() {
  const wurzel = ordner('em4me-zweites-lesen-');
  const tabellenPfad = path.join(wurzel, TABELLE);
  fs.writeFileSync(tabellenPfad, VORHER, 'utf8');
  let melde;
  const erreicht = new Promise((r) => (melde = r));
  const benenneUm = () => {
    melde();
    reihe._ruecksetzenFuerPruefungen();
    return new Promise(() => {});
  };
  void prozess({ klammer: { benenneUm } }).auftrag(wurzel, [AENDERUNG]);
  await erreicht;
  const pfad = path.join(sperrOrdner(wurzel), protokolleIn(wurzel)[0]);
  return { wurzel, tabellenPfad, pfad, inhalt: JSON.parse(lies(pfad)) };
}

/**
 * Der Neustart mit dem Austausch zwischen den beiden Lesungen: Beim Nehmen der
 * Protokoll-Sperren wird das Protokoll mit der geänderten Fassung neu
 * geschrieben. `lesungenDavor` zählt, wie oft der Wiederanlauf das Protokoll
 * vorher schon gelesen hat. Erwartet sind genau zwei Lesungen: die beim
 * Auflisten und die unter der Aufräum-Sperre, an der die Pfade geprüft werden;
 * die dritte ist die unter den Sperren des Protokolls. Bei nur einer Lesung
 * läge der Austausch vor der ersten Prüfung, und die Fälle wären auch ohne die
 * Behebung grün. Die Zahl hängt an der Bauweise des Wiederanlaufs: Kommt bei
 * einem Umbau eine Lesung dazu oder fällt eine weg, zieht sie mit.
 */
function neustartMitAustausch(liegt, aendere, anlauf = {}) {
  const lage = { ausgetauscht: 0, lesungenDavor: 0 };
  let lesungen = 0;
  const fsp = {
    ...fs.promises,
    readFile: async (pfad, ...rest) => {
      if (pfad === liegt.pfad) lesungen += 1;
      return fs.promises.readFile(pfad, ...rest);
    },
  };
  const p = prozess({ anlauf: { fsp, ...anlauf } });
  const nimm = p.verwaltung.nimmGeordnet;
  p.verwaltung.nimmGeordnet = async (...args) => {
    const neu = structuredClone(liegt.inhalt);
    aendere(neu);
    fs.writeFileSync(liegt.pfad, JSON.stringify(neu), 'utf8');
    lage.ausgetauscht += 1;
    lage.lesungenDavor = lesungen;
    return nimm.apply(p.verwaltung, args);
  };
  return { raeumeAuf: () => p.wiederanlauf.raeumeAuf(liegt.wurzel), lage };
}

// Nichts geschrieben: Die Tabelle trägt den alten Stand, die Schattenkopie liegt
// noch, kein Beleg ist angefügt, und das Protokoll bleibt für die Klärung liegen.
function erwarteUnberuehrt(liegt) {
  expect(lies(liegt.tabellenPfad)).toBe(VORHER);
  expect(schattenkopienIn(liegt.wurzel)).toHaveLength(1);
  expect(fs.existsSync(belegPfadFuer(liegt.tabellenPfad))).toBe(false);
  expect(protokolleIn(liegt.wurzel)).toHaveLength(1);
}

function erwarteAbgewiesen(ergebnis, lage, pfad) {
  expect(lage).toEqual({ ausgetauscht: 1, lesungenDavor: 2 });
  expect(ergebnis.ergebnisse).toMatchObject([{ lage: L.unvollstaendig, pfad }]);
}

describe('Wiederanlauf: das zweite Lesen des Protokolls prüft die Pfade erneut (4T-003562)', () => {
  it('AK1 Umbenennung mit Quelle außerhalb des Bereichs: nichts verschoben, Lage «unvollständig» mit diesem Pfad', async () => {
    const liegt = await liegenderAuftrag();
    const fremd = path.join(ordner('em4me-zweites-lesen-draussen-'), 'fremd.md');
    fs.writeFileSync(fremd, 'fremd', 'utf8');

    const neu = neustartMitAustausch(liegt, (inhalt) => {
      inhalt.umbenennungen[0].von = fremd;
    });
    const ergebnis = await neu.raeumeAuf();

    expect(lies(fremd)).toBe('fremd');
    erwarteAbgewiesen(ergebnis, neu.lage, fremd);
    erwarteUnberuehrt(liegt);
  });

  it('AK1 Umbenennung mit Ziel außerhalb des Bereichs: nichts verschoben, Lage «unvollständig» mit diesem Pfad', async () => {
    const liegt = await liegenderAuftrag();
    const ziel = path.join(ordner('em4me-zweites-lesen-draussen-'), TABELLE);

    const neu = neustartMitAustausch(liegt, (inhalt) => {
      inhalt.umbenennungen[0].nach = ziel;
    });
    const ergebnis = await neu.raeumeAuf();

    expect(fs.existsSync(ziel)).toBe(false);
    erwarteAbgewiesen(ergebnis, neu.lage, ziel);
    erwarteUnberuehrt(liegt);
  });

  it('AK2 Beleg-Pfad außerhalb des Bereichs: nichts angefügt und nichts umbenannt', async () => {
    const liegt = await liegenderAuftrag();
    const beleg = belegPfadFuer(path.join(ordner('em4me-zweites-lesen-draussen-'), TABELLE));

    const neu = neustartMitAustausch(liegt, (inhalt) => {
      inhalt.belege[0].pfad = beleg;
    });
    const ergebnis = await neu.raeumeAuf();

    expect(fs.existsSync(beleg)).toBe(false);
    erwarteAbgewiesen(ergebnis, neu.lage, beleg);
    erwarteUnberuehrt(liegt);
  });

  it('AK3 Papierkorb-Datei außerhalb des Bereichs: bleibt liegen, der Papierkorb wird nicht gerufen', async () => {
    const liegt = await liegenderAuftrag();
    const fremd = path.join(ordner('em4me-zweites-lesen-draussen-'), 'fremd.md');
    fs.writeFileSync(fremd, 'fremd', 'utf8');
    const gerufen = [];
    const papierkorb = async (pfad) => {
      gerufen.push(pfad);
      fs.rmSync(pfad, { force: true });
      return { ok: true };
    };

    const neu = neustartMitAustausch(
      liegt,
      (inhalt) => {
        inhalt.entsorgen = [fremd];
      },
      { papierkorb },
    );
    const ergebnis = await neu.raeumeAuf();

    expect(gerufen).toEqual([]);
    expect(lies(fremd)).toBe('fremd');
    erwarteAbgewiesen(ergebnis, neu.lage, fremd);
    erwarteUnberuehrt(liegt);
  });

  it('AK4 ein unverändert neu geschriebenes Protokoll wird wie bisher zu Ende geschrieben', async () => {
    const liegt = await liegenderAuftrag();

    const neu = neustartMitAustausch(liegt, () => {});
    const ergebnis = await neu.raeumeAuf();

    expect(neu.lage).toEqual({ ausgetauscht: 1, lesungenDavor: 2 });
    expect(ergebnis.ergebnisse).toMatchObject([
      {
        lage: L.fertiggeschrieben,
        tabellen: [TABELLE],
        umbenennungen: { ausgefuehrt: 1, uebersprungen: 0 },
        belege: { angefuegt: 1, uebersprungen: 0 },
      },
    ]);
    expect(lies(liegt.tabellenPfad)).toContain('| Chur');
    expect(await intakteBelege(liegt.tabellenPfad)).toHaveLength(1);
    expect(schattenkopienIn(liegt.wurzel)).toEqual([]);
    expect(protokolleIn(liegt.wurzel)).toEqual([]);
  });

  it('AK4 ohne doppelten Beleg: ein schon angefügter Beleg wird übersprungen', async () => {
    const liegt = await liegenderAuftrag();
    // Erledigt vor dem Absturz: die Umbenennung und das Anfügen des Belegs.
    const [umbenennung] = liegt.inhalt.umbenennungen;
    fs.renameSync(umbenennung.von, umbenennung.nach);
    fs.appendFileSync(liegt.inhalt.belege[0].pfad, liegt.inhalt.belege[0].text, 'utf8');

    const ergebnis = await prozess().wiederanlauf.raeumeAuf(liegt.wurzel);

    expect(ergebnis.ergebnisse).toMatchObject([
      {
        lage: L.fertiggeschrieben,
        umbenennungen: { ausgefuehrt: 0, uebersprungen: 1 },
        belege: { angefuegt: 0, uebersprungen: 1 },
      },
    ]);
    expect(lies(liegt.tabellenPfad)).toContain('| Chur');
    expect(await intakteBelege(liegt.tabellenPfad)).toHaveLength(1);
    expect(protokolleIn(liegt.wurzel)).toEqual([]);
  });
});
