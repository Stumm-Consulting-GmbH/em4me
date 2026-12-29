// 4T-002737 (Epic 3E-000396): Ablauf des Kanals `journals:uebertrageAufgaben`,
// der die offenen Aufgaben des jüngsten früheren Eintrags eines Journals in den
// Eintrag der Ziel-Periode überträgt.
//
// Die Logik liegt hier, getrennt von der Registrierung in area-journals.js,
// damit sie ohne Electron prüfbar ist: Jeder Zugriff auf Platte, Einstellungen,
// Puffer-Schicht und Dokument-Historie kommt als Abhängigkeit herein. Was
// übertragen wird, plant der Kern (src/shared/journal-uebertrag.js); hier
// stehen Quelle und Ziel (V1), die Prüfungen (V8, V16) und die Reihenfolge des
// Schreibens samt Rückweg (V9). Kein Zustand zwischen zwei Aufrufen, keine Uhr:
// Die Ziel-Periode kommt allein aus dem Zeitwert der Eingabe.
//
// 4T-002948 (Weg W20): Lesen, Planen und Schreiben laufen im Platz beider
// Dateien der Schreib-Reihe (src/main/documents/schreib-reihe.js), in
// Schlüssel-Ordnung. Beide Dateien werden zusammen verglichen und geschrieben,
// erst das Ziel, dann die Quelle; weicht ein Stand ab, liest der Weg neu und
// plant neu, höchstens dreimal. Die Rücknahme des Ziels nach einem Fehler an
// der Quelle vergleicht gegen den eigenen geschriebenen Text und schreibt nie
// über einen fremden Stand.
//
// Daneben die Auflistung der Markdown-Dateien unter einem Ordner des Bereichs,
// die auch der Kanal `journals:scanEintraege` benutzt.
'use strict';

const path = require('node:path');
const fsSync = require('node:fs');
const { isInsideArea } = require('../area/area-path');
const {
  normalizeJournalsConfig,
  periodOf,
  resolveEntryPath,
} = require('../../shared/journal-core');
const { ordneEintraegeZu, ordnerPraefix } = require('../../shared/journal-nachpflege');
const { planeUebertrag } = require('../../shared/journal-uebertrag');
const { TASK_STATE_DEFAULTS } = require('../../shared/markdown/plugins/tasks.js');
const { isExtensionEnabled } = require('../../shared/extensions/extensions-core');
const { buildTaskEnv } = require('../index/task-env.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { normalizeForCompare, readDiskState } = require('../documents/save-guard.js');
const { KEIN_UTF8 } = require('../documents/text-bytes.js');
const reihe = require('../documents/schreib-reihe.js');

// Grenze je Eintrag (V16): 5 MB in Bytes.
const MAX_BYTES = 5 * 1024 * 1024;
// Höchstzahl der Pfade, die das Fenster als ungespeichert nennen darf.
const MAX_UNGESPEICHERT = 500;
// Kappung der Auflistung, wie bisher in `journals:scanEintraege`.
const MAX_DATEIEN = 20000;
// BOM-Strip wie file:read und task:applyLineEdit (Escape-Form, kein
// unsichtbares Literal).
const BOM_RE = new RegExp('^\\uFEFF');

// Zeichen des Status «Übertragen» aus den vorbelegten Status, über den Namen.
const ZEICHEN_UEBERTRAGEN = (TASK_STATE_DEFAULTS.find((s) => s.name === 'migrated') || {}).char;

/**
 * Alle Markdown-Dateien unterhalb eines bereichsrelativen Ordners, als
 * bereichsrelative Pfade mit '/'. '' ist die Bereichs-Wurzel. Liegt der Ordner
 * außerhalb des Bereichs, `{ ok: false, error: 'outside-area' }`; ein fehlender
 * oder unlesbarer Ordner liefert eine leere Liste.
 *
 * @param {string} rootPath Bereichs-Wurzel.
 * @param {string} ordner Bereichsrelativer Ordner.
 * @returns {{ok: true, relPaths: string[], gekappt: boolean}|{ok: false, error: string}}
 */
function listeMarkdownDateien(rootPath, ordner) {
  const rel = typeof ordner === 'string' ? ordner : '';
  const wurzel = rel === '' ? rootPath : path.resolve(rootPath, rel);
  if (!isInsideArea(rootPath, wurzel) && wurzel !== rootPath) {
    return { ok: false, error: 'outside-area' };
  }
  const gefunden = [];
  let gekappt = false;
  const lauf = (abs) => {
    if (gekappt) return;
    let eintraege;
    try {
      eintraege = fsSync.readdirSync(abs, { withFileTypes: true });
    } catch {
      return; // fehlender oder unlesbarer Ordner: nichts zu holen
    }
    for (const e of eintraege) {
      if (gekappt) return;
      const kind = path.join(abs, e.name);
      if (e.isDirectory()) lauf(kind);
      else if (e.isFile() && e.name.toLowerCase().endsWith('.md')) {
        // Abgeschnitten ist die Auflistung erst, wenn eine weitere
        // Markdown-Datei über die Grenze hinaus da ist.
        if (gefunden.length >= MAX_DATEIEN) {
          gekappt = true;
          return;
        }
        gefunden.push(path.relative(rootPath, kind).split(path.sep).join('/'));
      }
    }
  };
  lauf(wurzel);
  return { ok: true, relPaths: gefunden, gekappt };
}

function nameOhneEndung(abs) {
  return path.parse(abs).name;
}

// Weicht der Stand irgendeines Fensters vom Platten-Stand ab? Ohne Stände
// nein. Verglichen wird wie beim Speicher-Schutz ohne BOM und mit
// vereinheitlichten Zeilenenden, weil der Reiter seinen Text in dieser Form
// hält (save-guard.js). Eine Antwort, die keine Liste ist, gilt als
// abweichend: Eine fehlerhafte Auskunft darf den Kanal nicht weniger
// vorsichtig machen.
function pufferWeichtAb(staende, platte) {
  if (!Array.isArray(staende)) return true;
  const vergleich = normalizeForCompare(platte);
  return staende.some((s) => typeof s !== 'string' || normalizeForCompare(s) !== vergleich);
}

// Liste der vom Fenster genannten ungespeicherten Pfade als Vergleichs-Schlüssel.
// Fehlt das Feld, ist sie leer. Ein vorhandenes Feld, das keine Liste aus Texten
// ist, und mehr als 500 Einträge sind eine ungültige Eingabe (null): Eine
// fehlerhafte Liste darf den Kanal nicht weniger vorsichtig machen.
function ungespeichertListe(roh) {
  if (roh === undefined || roh === null) return new Set();
  if (!Array.isArray(roh) || roh.length > MAX_UNGESPEICHERT) return null;
  if (!roh.every((p) => typeof p === 'string')) return null;
  // AUSLEGUNG: Vor dem Vergleichs-Schlüssel wird der Pfad mit path.normalize in
  // die Form der Plattform gebracht, damit «/» und «\» unter Windows gleich
  // gelten; leere Texte entfallen.
  return new Set(roh.filter((p) => p !== '').map((p) => pathCompareKey(path.normalize(p))));
}

// Das Journal und sein roher Eintrag der Bereichsdatei. Modus und Abschnitt
// des Übertrags liest der Kanal aus dem rohen Eintrag; die Normalisierung
// (journal-model.js) führt dieselben Felder mit denselben Vorgaben.
function findeJournal(roheSektion, journalId) {
  const konfig = normalizeJournalsConfig(roheSektion);
  const journal = konfig ? konfig.journals.find((j) => j.id === journalId) : null;
  if (!journal) return null;
  const roheListe = roheSektion && Array.isArray(roheSektion.journals) ? roheSektion.journals : [];
  const roh =
    roheListe.find(
      (r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id.trim() === journalId,
    ) || {};
  return { journal, roh };
}

/**
 * Führt den Übertrag aus.
 *
 * @param {object} a Abhängigkeiten.
 * @param {{rootPath: string}|null} a.bereich Bereich des absendenden Fensters.
 * @param {object|null} a.fenster Absendendes Fenster (Besitzer der Historie).
 * @param {(rootPath: string) => Promise<object|undefined>} a.leseJournalsKonfig
 *   Rohe Journal-Sektion der Bereichsdatei.
 * @param {(rootPath: string, ordner: string) => object} a.listeEintraege
 *   Auflistung der Markdown-Dateien (Form von `listeMarkdownDateien`).
 * @param {(abs: string) => Promise<boolean>} a.istDatei Existiert die Datei?
 * @param {(abs: string) => Promise<number>} a.groesse Größe der Datei in Bytes,
 *   ohne sie zu lesen.
 * @param {(abs: string) => Promise<string>} a.leseDatei Datei als UTF-8-Text.
 * @param {Function} [a.ersetzeTeile] Nur für Prüfungen: an Stelle von
 *   `ersetzeTeileVerglichen` des Schreib-Bausteins, gleiche Form.
 * @param {Function} [a.ersetze] Nur für Prüfungen: an Stelle von
 *   `ersetzeVerglichen` des Schreib-Bausteins (Rücknahme des Ziels).
 * @param {(abs: string) => string[]} a.pufferTexte Die Stände, die die Fenster
 *   der Puffer-Schicht für diese Datei gemeldet haben, je Fenster einer (leer,
 *   wenn keines einen hält). Darunter sind Stände, die dem Platten-Stand
 *   gleichen (jeder Reiter mit Editor meldet seinen Text, auch nach stillem
 *   Neuladen); ungespeichert ist erst ein abweichender Stand, gleich in
 *   welchem Fenster.
 * @param {() => object} a.einstellungen Werte für `buildTaskEnv`
 *   (`disabledExtensions`, `tasksConfig`, `taskStates`).
 * @param {object} [a.historie] `resolveHistoryFor` und `recordMddOnSave` der
 *   Dokument-Historie.
 * @param {(meldung: string, fehler?: unknown) => void} [a.protokoll] Warnung.
 * @param {object} eingabe `{ journalId, periodStartMs, ungespeichert }` vom Fenster.
 * @returns {Promise<object>} Antwort des Kanals.
 */
async function fuehreUebertragAus(a, eingabe) {
  const protokoll = typeof a.protokoll === 'function' ? a.protokoll : () => {};
  const e = eingabe && typeof eingabe === 'object' ? eingabe : {};
  const journalId = typeof e.journalId === 'string' ? e.journalId : '';
  if (
    journalId === '' ||
    typeof e.periodStartMs !== 'number' ||
    !Number.isFinite(e.periodStartMs)
  ) {
    return { ok: false, grund: 'ungueltig' };
  }
  const fensterUngespeichert = ungespeichertListe(e.ungespeichert);
  if (fensterUngespeichert === null) return { ok: false, grund: 'ungueltig' };
  // AUSLEGUNG: Ein Fenster ohne Bereich ist eine ungültige Eingabe.
  const bereich = a.bereich;
  if (!bereich || typeof bereich.rootPath !== 'string') return { ok: false, grund: 'ungueltig' };
  const root = bereich.rootPath;

  const gefunden = findeJournal(await a.leseJournalsKonfig(root), journalId);
  if (!gefunden) return { ok: false, grund: 'ungueltig' };
  const { journal, roh } = gefunden;
  const zielPeriode = periodOf(e.periodStartMs, journal.granularity);
  const zielRel = zielPeriode ? resolveEntryPath(journal, zielPeriode) : null;
  if (!zielRel || !zielRel.ok) return { ok: false, grund: 'ungueltig' };
  const zielAbs = path.resolve(root, zielRel.relPath);
  if (!isInsideArea(root, zielAbs)) return { ok: false, grund: 'ungueltig' };

  // (1) Erweiterungen «Journale» und «Aufgaben».
  const werte = (typeof a.einstellungen === 'function' && a.einstellungen()) || {};
  const aus = Array.isArray(werte.disabledExtensions) ? werte.disabledExtensions : [];
  const umgebung = buildTaskEnv(werte);
  if (!isExtensionEnabled('journals', aus) || !umgebung.enabled) {
    return { ok: false, grund: 'erweiterung-aus' };
  }

  // (2) Ziel muss existieren.
  if (!(await a.istDatei(zielAbs))) return { ok: false, grund: 'kein-ziel' };

  // (3) Quelle: jüngster vorhandener Eintrag mit Periode vor der des Ziels.
  const liste = a.listeEintraege(root, ordnerPraefix(journal));
  if (!liste || !liste.ok) return { ok: false, grund: 'ungueltig' };
  // Eine abgeschnittene Auflistung kann den jüngsten früheren Eintrag
  // verfehlen; dann wird nichts übertragen statt aus dem falschen Eintrag.
  if (liste.gekappt) return { ok: false, grund: 'zu-viele-dateien' };
  const { treffer } = ordneEintraegeZu(journal, liste.relPaths, { aroundMs: e.periodStartMs });
  const frueher = treffer.filter((t) => t.period.startMs < zielPeriode.startMs);
  if (frueher.length === 0) return { ok: false, grund: 'kein-frueherer-eintrag' };
  const quelleAbs = path.resolve(root, frueher[frueher.length - 1].relPath);
  if (!isInsideArea(root, quelleAbs)) return { ok: false, grund: 'ungueltig' };
  const quelle = nameOhneEndung(quelleAbs);

  // (4) Ungespeicherte Stände, erster Teil: Liste des Fensters. Der zweite
  // Teil, die Puffer-Schicht des Hauptprozesses, braucht den Platten-Text und
  // folgt deshalb nach dem Lesen (5).
  // AUSLEGUNG: Sind beide Einträge ungespeichert, nennt die Antwort die Quelle.
  const antwortUngespeichert = (abs) => ({
    ok: false,
    grund: 'ungespeichert',
    eintrag: nameOhneEndung(abs),
  });
  for (const abs of [quelleAbs, zielAbs]) {
    if (fensterUngespeichert.has(pathCompareKey(abs))) return antwortUngespeichert(abs);
  }

  // (5) Größe vor dem Platz: Sie liest nichts, was geschrieben wird. Die
  // Prüfung am gelesenen Text bleibt im Platz als zweite Linie.
  const zuGrossAufDerPlatte = async () =>
    (await a.groesse(quelleAbs)) > MAX_BYTES || (await a.groesse(zielAbs)) > MAX_BYTES;
  try {
    if (await zuGrossAufDerPlatte()) return { ok: false, grund: 'zu-gross' };
  } catch (err) {
    // AUSLEGUNG: Ist eine der beiden Dateien zwischen Bestimmen und Lesen
    // verschwunden oder unlesbar geworden, gilt das als Änderung.
    protokoll('Übertrag offener Aufgaben: Eintrag nicht lesbar', err);
    return { ok: false, grund: 'geaendert' };
  }

  // (6) bis (9) im Platz beider Dateien (4T-002948).
  const ausgang = await reihe.inDerReihe([quelleAbs, zielAbs], () =>
    uebertrageImPlatz({
      a,
      root,
      quelleAbs,
      zielAbs,
      umgebung,
      roh,
      protokoll,
      antwortUngespeichert,
      zuGrossAufDerPlatte,
    }),
  );
  if (!ausgang.ok) return ausgang.antwort;
  const { plan } = ausgang;

  // (11) Antwort.
  return {
    ok: true,
    anzahl: plan.anzahl,
    eingesetzt: plan.eingesetzt,
    quelle,
    einfuegungen: plan.einfuegungen,
  };
}

// 4T-002948: Lesen, Planen, Schreiben und Rückweg im Platz beider Dateien.
// Liefert `{ ok: true, plan }` oder `{ ok: false, antwort }` mit der Antwort
// des Kanals. Die Änderung, die bei einem erneuten Versuch noch einmal läuft
// (`planen`), arbeitet nur am gelesenen Stand; die Historie folgt genau
// einmal nach dem erfolgreichen Schreiben beider Dateien (Auflage 1 der
// Steuerung).
async function uebertrageImPlatz(k) {
  const { a, root, quelleAbs, zielAbs, umgebung, roh, protokoll, antwortUngespeichert } = k;
  const ersetzeTeile =
    typeof a.ersetzeTeile === 'function' ? a.ersetzeTeile : reihe.ersetzeTeileVerglichen;
  const ersetze = typeof a.ersetze === 'function' ? a.ersetze : reihe.ersetzeVerglichen;
  const quelle = nameOhneEndung(quelleAbs);

  // Ungespeicherte Stände, zweiter Teil: Irgendein Fenster hält für Quelle
  // oder Ziel einen Stand, der vom Platten-Stand abweicht.
  const pruefePuffer = (stand) => {
    for (const [abs, platte] of [
      [quelleAbs, stand.quellText],
      [zielAbs, stand.zielText],
    ]) {
      if (pufferWeichtAb(a.pufferTexte(abs), platte)) return antwortUngespeichert(abs);
    }
    return null;
  };

  let versuch = 0;
  let geschrieben = null;
  const ergebnis = await reihe.mitErneutemVersuch({
    lesen: async () => {
      versuch += 1;
      try {
        // Ab dem zweiten Versuch hat sich ein Eintrag geändert; ist er dabei
        // über die Grenze gewachsen, gilt das wie bisher als Änderung.
        if (versuch > 1 && (await k.zuGrossAufDerPlatte())) {
          return { abbruch: { ok: false, grund: 'geaendert' } };
        }
        return { quellText: await a.leseDatei(quelleAbs), zielText: await a.leseDatei(zielAbs) };
      } catch (err) {
        protokoll('Übertrag offener Aufgaben: Eintrag nicht lesbar', err);
        return { abbruch: { ok: false, grund: 'geaendert' } };
      }
    },
    planen: (stand) => {
      if (stand.abbruch) return stand.abbruch;
      if (
        Buffer.byteLength(stand.quellText, 'utf8') > MAX_BYTES ||
        Buffer.byteLength(stand.zielText, 'utf8') > MAX_BYTES
      ) {
        return { ok: false, grund: versuch > 1 ? 'geaendert' : 'zu-gross' };
      }
      const puffer = pruefePuffer(stand);
      if (puffer) return puffer;
      const plan = planeUebertrag(stand.quellText, stand.zielText, {
        modus: roh.carryOverMode === 'remove' ? 'remove' : 'mark',
        abschnitt: typeof roh.carryOverSection === 'string' ? roh.carryOverSection : '',
        globalFilter: umgebung.globalFilter,
        statusTypeOf: umgebung.statusTypeOf,
        zeichen: ZEICHEN_UEBERTRAGEN,
      });
      if (plan.ok) return plan;
      if (plan.grund === 'nichts-offen' || plan.grund === 'abschnitt-fehlt') {
        return { ok: false, grund: plan.grund, quelle };
      }
      return { ok: false, grund: plan.grund };
    },
    schreiben: async (plan, stand) => {
      // Die Puffer-Schicht kann seit dem Planen einen neuen Stand tragen;
      // geprüft wird unmittelbar vor dem Schreiben, ohne Asynchrones dazwischen.
      const puffer = pruefePuffer(stand);
      if (puffer) return puffer;
      // Ohne Selbst-Schreib-Marke wie bisher: Offene Reiter beider Einträge
      // laden den übertragenen Stand still neu (V9).
      const r = await ersetzeTeile(
        [
          { pfad: zielAbs, inhalt: plan.zielNeu, erwartet: stand.zielText },
          { pfad: quelleAbs, inhalt: plan.quelleNeu, erwartet: stand.quellText },
        ],
        { bereichsWurzel: root },
      );
      if (r.ok) {
        geschrieben = { plan, stand };
        return { ok: true };
      }
      if (r.reason === 'conflict' || typeof r.grund === 'string') return r;
      if (r.reason === 'busy') return { ok: false, grund: 'geaendert', code: 'busy' };
      // 4T-003456: Einer der beiden Einträge liegt nicht in UTF-8 vor. Der
      // Baustein prüft beide vor dem ersten Schreiben; geschrieben ist nichts.
      if (r.reason === KEIN_UTF8) {
        return { ok: false, grund: KEIN_UTF8, eintrag: nameOhneEndung(r.pfad || quelleAbs) };
      }
      if (r.reason === 'definitionAbgewiesen') {
        protokoll('Übertrag offener Aufgaben: vom Schutz der Definition abgewiesen', r.urteil);
        return { ok: false, grund: 'schreibfehler', code: 'definitionAbgewiesen' };
      }
      // Ein Fehler am Ziel lässt beide Dateien unberührt; einer an der Quelle
      // kann nach dem geschriebenen Ziel liegen und führt zur Rücknahme.
      if (r.pfad !== quelleAbs) {
        protokoll('Übertrag offener Aufgaben: Ziel nicht geschrieben', r.error);
        return { ok: false, grund: 'schreibfehler' };
      }
      protokoll(
        'Übertrag offener Aufgaben: Quelle nicht geschrieben, Ziel wird zurückgeschrieben',
        r.error,
      );
      return nimmZielZurueck({ ersetze, zielAbs, root, plan, stand, protokoll });
    },
  });

  if (!ergebnis || ergebnis.ok !== true) {
    if (ergebnis && ergebnis.reason === 'collision') {
      return { ok: false, antwort: { ok: false, grund: 'geaendert', code: 'collision' } };
    }
    return { ok: false, antwort: ergebnis };
  }

  // (10) Dokument-Historie beider Dateien, mit dem gelesenen Stand als
  // Vor-Stand, damit Vergleich und Historie zum selben Stand gehören.
  await trageHistorieEin(
    a,
    [
      { abs: zielAbs, neu: geschrieben.plan.zielNeu, vorher: geschrieben.stand.zielText },
      { abs: quelleAbs, neu: geschrieben.plan.quelleNeu, vorher: geschrieben.stand.quellText },
    ],
    protokoll,
  );
  return { ok: true, plan: geschrieben.plan };
}

// (9) Rückweg, Auflage 2 der Steuerung: Das Ziel wird nur zurückgeschrieben,
// wenn es noch den eigenen geschriebenen Text trägt. Trägt es einen fremden
// Stand, bleibt es stehen; die übertragenen Aufgaben stehen dann in beiden
// Einträgen, und der Anwender bekommt dafür einen eigenen Satz. Ein Ziel, das
// noch auf seinem vorigen Stand steht, war nie geschrieben (ein Lesefehler an
// der Quelle vor dem Schreiben).
async function nimmZielZurueck({ ersetze, zielAbs, root, plan, stand, protokoll }) {
  const zurueck = await ersetze(zielAbs, stand.zielText, {
    erwartet: plan.zielNeu,
    bereichsWurzel: root,
  });
  if (zurueck && zurueck.ok) return { ok: false, grund: 'schreibfehler', zielZurueck: true };
  if (zurueck && zurueck.reason === 'conflict') {
    const jetzt = await readDiskState(zielAbs);
    if (jetzt.ok && jetzt.text === normalizeForCompare(stand.zielText)) {
      return { ok: false, grund: 'schreibfehler', zielZurueck: true };
    }
    // Ist das Ziel inzwischen verschwunden, stehen die Aufgaben nur noch offen
    // in der Quelle; die Antwort ist das allgemeine Scheitern.
    if (!jetzt.ok && jetzt.code === 'ENOENT') {
      protokoll('Übertrag offener Aufgaben: Ziel nach dem Zusammenstoß verschwunden');
      return { ok: false, grund: 'schreibfehler' };
    }
    // Ist der Stand des Ziels sonst nicht lesbar, ist eine fremde Änderung nicht
    // belegt; die Antwort sagt dann nur, dass es nicht zurückgeschrieben ist.
    if (!jetzt.ok) {
      protokoll('Übertrag offener Aufgaben: Stand des Ziels nach dem Zusammenstoß nicht lesbar');
      return { ok: false, grund: 'schreibfehler', zielZurueck: false };
    }
    protokoll('Übertrag offener Aufgaben: Ziel fremd geändert, nicht zurückgeschrieben');
    return { ok: false, grund: 'schreibfehler', zielZurueck: false, zielFremdGeaendert: true };
  }
  protokoll('Übertrag offener Aufgaben: Ziel nicht zurückgeschrieben', zurueck && zurueck.error);
  return { ok: false, grund: 'schreibfehler', zielZurueck: false };
}

// AUSLEGUNG: Die Historie wird nach dem Vorbild von task:applyLineEdit je
// Datei aufgelöst und eingetragen; ein Fehler lässt den Eintrag für diese
// Datei aus und macht das Schreiben nicht rückgängig. Der Vor-Stand ist der
// im Platz gelesene Text, vereinheitlicht wie bei `readPreviousTextFor`.
async function trageHistorieEin(a, dateien, protokoll) {
  const h = a.historie;
  if (!h || typeof h.resolveHistoryFor !== 'function') return;
  for (const d of dateien) {
    try {
      const recordHistory = (await h.resolveHistoryFor(a.fenster, d.abs, d.neu)).effective;
      if (!recordHistory) continue;
      const newTextNorm = d.neu.replace(BOM_RE, '').replace(/\r\n/g, '\n');
      await h.recordMddOnSave(a.fenster, d.abs, normalizeForCompare(d.vorher), newTextNorm);
    } catch (err) {
      protokoll('Übertrag offener Aufgaben: Historie nicht eingetragen', err);
    }
  }
}

module.exports = {
  fuehreUebertragAus,
  listeMarkdownDateien,
  // 4T-002899: dieselbe Regel für das Ergänzen der Journal-Eigenschaften.
  pufferWeichtAb,
  ungespeichertListe,
  ZEICHEN_UEBERTRAGEN,
  MAX_BYTES,
  MAX_UNGESPEICHERT,
};
