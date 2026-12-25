// 4T-002889 (Story 4S-001263): Der Schutz der Definition beim Entfernen,
// Verschieben und Umbenennen einer Tabellen-Datei oder eines Steckbriefs.
//
// **Warum eine eigene Prüfung neben dem Definitions-Schutz.** Der Schutz in
// `definitions-schutz.js` vergleicht zwei Stände eines Textes, den ein
// Schreibweg speichern will. Ein Eingriff in die Datei selbst (Papierkorb,
// Umbenennen, Verschieben) hat keinen neuen Text; er nimmt die Definition als
// Ganzes weg oder trennt sie von ihrem Namen. Er verlangt deshalb dasselbe
// Recht wie die Änderung der Definition, «Definition ändern» (`define`):
// eine Tabellen-Datei an ihrer Tabelle, der Steckbrief an allen Tabellen der
// Datenbank (Entscheidung 94 des Auftraggebers vom 2026-11-26).
//
// **Ein Modul für alle Wege im Programm** (Entscheidung 105): der Papierkorb
// des Panels «Bereich» (`area:trashFile`), das Umbenennen (`file:rename`), das
// Verschieben einer Kapitel-Datei im Buch und die Workflow-Befehle `delete`,
// `move` und `rename` rufen diese eine Prüfung, bevor sie etwas ändern. Das
// Panel fragt sie zusätzlich vorab über `area:eingriffPruefen`, damit eine
// Abweisung keinen Reiter schließt.
//
// **Mehrere Steckbriefe: die Schnittmenge** (Entscheidung 107). Die
// Rechte-Auflösung der Schnittstelle liest nur den ersten Steckbrief. Hier wird
// jeder vorhandene Steckbrief für sich ausgewertet, über eine Teil-Sicht, die
// außer ihm keinen Steckbrief führt, und mit derselben Auflösung
// (`rechteZumSchreiben`). Erlaubt ist der Eingriff nur, wenn die eigene Rolle in
// jedem Steckbrief das Recht hat. Fehlt es in einem, während ein anderer es
// gewährt, ist das der **Restfall**: Ein überzähliger Steckbrief sperrt auch den
// Verwalter, und die Meldung sagt, dass er außerhalb des Programms entfernt
// werden muss (Auflage 1 der Antwort 13). Das ist gewollt: Die Rechte gelten
// für den Zugriff über das Programm, nie für die Dateien selbst.
//
// **Erkennung am Inhalt und am Index.** Ob eine Datei Tabelle oder Steckbrief
// ist, sagt ihr gespeicherter Dateikopf; dazu die Marken des Index, falls der
// Kopf gerade nicht lesbar ist. Eine Erkennung allein über den Index ginge bei
// einem noch nicht bereiten Index am Schutz vorbei (Muster `kartei-weichen.js`).
//
// **Fail closed.** Ist die Sicht nicht bereit oder ein Steckbrief nicht
// lesbar, wird abgewiesen. Ohne geltende Rolle ist alles erlaubt (E12.5). Im
// Aus-Zustand der Erweiterung «Datenbank» prüft das Modul nichts (S11).
//
// Eigener Zustand: keiner.
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter');
const { datenbankMarken } = require('../../shared/database/behaelter');
const { markierteDateien, tabellenName, rechteZumSchreiben } = require('./table-catalog.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { frageMitBereichsVorrang } = require('./definitions-schutz.js');

// BOM als Escape-Form wie in `definitions-schutz.js`.
const BOM_RE = new RegExp('^﻿');
const MD_RE = /\.(md|markdown|mdown|mkd)$/i;

// Die Fehler-Angabe der Kanäle bei einer Abweisung; der Satz reist in `meldung`.
const EINGRIFF_FEHLER = 'databaseDefine';

// Derselbe Ort, ohne Rücksicht auf die Schreibweise; Groß- und Kleinschreibung
// nach dem Dateisystem der Plattform (`pathCompareKey`).
function ortsSchluessel(p) {
  return pathCompareKey(path.resolve(String(p)));
}

// Die Erlaubnis `define` an einer Tabelle, ohne Rücksicht auf die Schreibung
// des Namens (dieselbe Regel wie `darfDefinieren` im Definitions-Schutz).
function darfDefinieren(rechte, name) {
  const klein = String(name).toLowerCase();
  const treffer = Object.keys(rechte || {}).find((n) => n.toLowerCase() === klein);
  return treffer !== undefined && !!rechte[treffer] && rechte[treffer].define === true;
}

// Die Marken einer Datei aus dem Index der Sicht, ohne Rücksicht auf die Schreibweise.
function markenImIndex(sicht, pfad) {
  const karte = sicht && sicht.dbKindsPerFile;
  if (!karte || typeof karte.get !== 'function') return [];
  const direkt = karte.get(pfad);
  if (Array.isArray(direkt)) return direkt;
  const gesucht = ortsSchluessel(pfad);
  for (const [p, marken] of karte) {
    if (ortsSchluessel(p) === gesucht && Array.isArray(marken)) return marken;
  }
  return [];
}

// Eine Sicht, die von mehreren Steckbriefen nur `steckbrief` führt; Tabellen
// und übrige Marken bleiben. So löst `rechteZumSchreiben` genau diesen auf.
function teilSicht(sicht, steckbrief) {
  const karte = new Map();
  for (const [p, marken] of sicht.dbKindsPerFile || new Map()) {
    if (!Array.isArray(marken)) continue;
    karte.set(p, p === steckbrief ? marken : marken.filter((m) => m !== 'database'));
  }
  return { ...sicht, dbKindsPerFile: karte };
}

/**
 * Baut die Prüfung der Verdrahtung.
 *
 * @param {object} deps Nähte.
 * @param {(pfad: string|null, bereichsWurzel: string|null) => {status: string,
 *   meta: object|null, sicht: object|null}} deps.tabellenSicht Die Sicht des
 *   Index ohne Puffer (`datenbankSicht(…, { ohnePuffer: true })`).
 * @param {(sicht: object, optionen: {zusatzNamen: string[]}) => Promise<object>}
 *   [deps.rechteDerSicht] Die Auflösung über einer gegebenen Sicht; Vorgabe
 *   ist die der Schnittstelle (`rechteZumSchreiben`) mit demselben
 *   Dateizugriff, eine eigene nur für Prüffälle.
 * @param {() => boolean} deps.erweiterungAktiv Schalter der Erweiterung «Datenbank».
 * @param {object} [deps.fsp] Dateizugriff (`readFile`, `readdir`); Vorgabe `fs/promises`.
 * @returns {{pruefeDatei: Function, pruefeDateien: Function, pruefeOrdner: Function}}
 */
function erzeugeEingriffsSchutz({
  tabellenSicht,
  rechteDerSicht: eigeneAufloesung,
  erweiterungAktiv,
  fsp = fs,
}) {
  if (typeof tabellenSicht !== 'function')
    throw new TypeError('erzeugeEingriffsSchutz: tabellenSicht ist Pflicht');
  if (eigeneAufloesung !== undefined && typeof eigeneAufloesung !== 'function')
    throw new TypeError('erzeugeEingriffsSchutz: rechteDerSicht muss eine Funktion sein');
  // Vorgabe: die Auflösung der Schnittstelle; die Verdrahtung reicht nur den
  // Dateizugriff herein (4T-002889, Ratsche der Verdrahtungs-Datei).
  const rechteDerSicht =
    eigeneAufloesung ||
    ((sicht, { zusatzNamen = [] } = {}) => rechteZumSchreiben({ sicht, fsp, zusatzNamen }));

  const aus = () => typeof erweiterungAktiv === 'function' && !erweiterungAktiv();

  // Die Marken des gespeicherten Dateikopfs; eine unlesbare Datei hat keine.
  async function markenDesInhalts(pfad) {
    try {
      const text = String(await fsp.readFile(pfad, 'utf8')).replace(BOM_RE, '');
      const kopf = extractFrontmatter(text);
      return kopf.parseError ? [] : datenbankMarken(kopf.data);
    } catch {
      return [];
    }
  }

  function nichtBestimmbar(art, tabelle, grund, pfad) {
    return { abgewiesen: true, code: 'defineRechteNichtBestimmbar', art, tabelle, grund, pfad };
  }

  // Urteil über eine Datei mit bekannten Marken an einer bereiten Sicht.
  async function urteil(pfad, marken, lage) {
    const art = marken.includes('database') ? 'steckbrief' : 'tabelle';
    const eigene = marken.includes('table') ? tabellenName(pfad) : null;
    if (lage.status !== 'ready' || !lage.sicht) {
      const grund = typeof lage.status === 'string' ? lage.status : 'unavailable';
      return nichtBestimmbar(art, eigene, grund, pfad);
    }
    const { steckbriefe } = markierteDateien(lage.sicht);
    const sichten =
      steckbriefe.length <= 1 ? [lage.sicht] : steckbriefe.map((s) => teilSicht(lage.sicht, s));
    const zusatzNamen = eigene ? [eigene] : [];
    let gewaehrt = 0;
    let fehlt = null;
    for (const sicht of sichten) {
      const antwort = await rechteDerSicht(sicht, { zusatzNamen });
      if (!antwort || antwort.status !== 'ready' || !antwort.rechte) {
        const grund =
          antwort && typeof antwort.status === 'string' ? antwort.status : 'antwortUngueltig';
        return nichtBestimmbar(art, eigene, grund, pfad);
      }
      if (typeof antwort.rolle !== 'string') {
        gewaehrt += 1;
        continue;
      }
      // Zuerst die eigene Tabelle, beim Steckbrief danach alle übrigen in fester
      // Reihenfolge, damit die Meldung bei gleichem Stand dieselbe Tabelle nennt.
      const pflicht = eigene ? [eigene] : [];
      if (art === 'steckbrief') pflicht.push(...Object.keys(antwort.rechte).sort());
      const name = pflicht.find((n) => !darfDefinieren(antwort.rechte, n));
      if (name === undefined) gewaehrt += 1;
      else if (fehlt === null) fehlt = { tabelle: name, rolle: antwort.rolle };
    }
    if (fehlt === null) return { abgewiesen: false, lage: 'erlaubt' };
    return {
      abgewiesen: true,
      code: 'defineNichtErlaubt',
      art,
      tabelle: fehlt.tabelle,
      rolle: fehlt.rolle,
      restfall: steckbriefe.length > 1 && gewaehrt > 0,
      pfad,
    };
  }

  /**
   * Darf die Datei entfernt, verschoben oder umbenannt werden?
   *
   * @param {{pfad: string, bereichsWurzel?: string|null}} auftrag
   * @returns {Promise<object>} `{ abgewiesen: false, lage }` oder
   *   `{ abgewiesen: true, code, art, tabelle, rolle?, grund?, restfall?, pfad }`.
   */
  async function pruefeDatei({ pfad, bereichsWurzel = null }) {
    if (aus()) return { abgewiesen: false, lage: 'ausgeschaltet' };
    if (typeof pfad !== 'string' || pfad === '') return { abgewiesen: false, lage: 'keinPfad' };
    const lage = tabellenSicht(pfad, bereichsWurzel) || {};
    const marken = new Set(await markenDesInhalts(pfad));
    if (lage.status === 'ready') for (const m of markenImIndex(lage.sicht, pfad)) marken.add(m);
    if (!marken.has('table') && !marken.has('database'))
      return { abgewiesen: false, lage: 'keineDefinition' };
    return urteil(pfad, [...marken], lage);
  }

  /**
   * Wie `pruefeDatei` für mehrere Dateien; die erste Abweisung gilt.
   *
   * @param {{pfade: string[], bereichsWurzel?: string|null}} auftrag
   * @returns {Promise<object>}
   */
  async function pruefeDateien({ pfade, bereichsWurzel = null }) {
    if (aus()) return { abgewiesen: false, lage: 'ausgeschaltet' };
    for (const pfad of Array.isArray(pfade) ? pfade : []) {
      const ergebnis = await pruefeDatei({ pfad, bereichsWurzel });
      if (ergebnis.abgewiesen) return ergebnis;
    }
    return { abgewiesen: false, lage: 'erlaubt' };
  }

  // Alle Markdown-Dateien unter einem Ordner, für den Fall ohne bereite Sicht.
  async function dateienUnter(ordner) {
    const gefunden = [];
    const offen = [ordner];
    while (offen.length > 0) {
      const aktuell = offen.pop();
      let eintraege;
      try {
        // 4T-002889 (Review Runde 1, Nr. 6): über die Naht `fsp` wie `readFile`.
        eintraege = await fsp.readdir(aktuell, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const eintrag of eintraege) {
        const voll = path.join(aktuell, eintrag.name);
        if (eintrag.isDirectory()) offen.push(voll);
        else if (eintrag.isFile() && MD_RE.test(eintrag.name)) gefunden.push(voll);
      }
    }
    return gefunden.sort();
  }

  /**
   * Darf der Ordner samt Inhalt entfernt werden? Jede Tabellen-Datei und jeder
   * Steckbrief darin wird geprüft, bevor etwas geschieht; die erste Abweisung
   * gilt für den ganzen Ordner («alles oder nichts»).
   *
   * @param {{ordner: string, bereichsWurzel?: string|null}} auftrag
   * @returns {Promise<object>}
   */
  async function pruefeOrdner({ ordner, bereichsWurzel = null }) {
    if (aus()) return { abgewiesen: false, lage: 'ausgeschaltet' };
    const lage = tabellenSicht(null, bereichsWurzel) || {};
    const praefix = ortsSchluessel(ordner);
    const darunter = (p) => {
      const k = ortsSchluessel(p);
      return (
        k === praefix || k.startsWith(praefix.endsWith(path.sep) ? praefix : praefix + path.sep)
      );
    };
    let kandidaten;
    if (lage.status === 'ready' && lage.sicht) {
      const { tabellen, steckbriefe } = markierteDateien(lage.sicht);
      kandidaten = [...tabellen, ...steckbriefe].filter(darunter).sort();
    } else {
      kandidaten = await dateienUnter(ordner);
    }
    return pruefeDateien({ pfade: kandidaten, bereichsWurzel });
  }

  return { pruefeDatei, pruefeDateien, pruefeOrdner };
}

/**
 * Der Satz einer Abweisung für Panel, Umbenennen und Buch, in der Sprache des
 * Fensters. Das Recht heißt wie in der Rollen-Einstellung des Programms.
 *
 * @param {object} urteil Abweisung aus der Prüfung.
 * @param {(key: string) => string} t Übersetzung.
 * @returns {string}
 */
function eingriffsText(urteil, t) {
  let schluessel = 'database.eingriff.nichtBestimmbar';
  if (urteil.code === 'defineNichtErlaubt') {
    if (urteil.restfall) schluessel = 'database.eingriff.restfall';
    else if (urteil.art === 'steckbrief') schluessel = 'database.eingriff.steckbrief';
    else schluessel = 'database.eingriff.tabelle';
  }
  const werte = {
    rolle: urteil.rolle || '',
    tabelle: urteil.tabelle || '',
    recht: t('database.overview.allow.define'),
  };
  return String(t(schluessel)).replace(/\{(rolle|tabelle|recht)\}/g, (_, k) => werte[k]);
}

/**
 * Die Antwort eines Kanals bei einer Abweisung: sprachneutral das Urteil, dazu
 * der Satz in der Sprache des Fensters.
 *
 * @param {object} urteil Abweisung aus der Prüfung.
 * @param {(key: string) => string} t Übersetzung.
 * @returns {{ok: false, error: string, meldung: string, eingriff: object}}
 */
function eingriffsAbweisung(urteil, t) {
  return { ok: false, error: EINGRIFF_FEHLER, meldung: eingriffsText(urteil, t), eingriff: urteil };
}

/** Die Fehlschlag-Codes der Workflow-Schritte zu einer Abweisung. */
const EINGRIFF_CODES = Object.freeze([
  'dbDefineMissing',
  'dbDefineMissingDatabase',
  'dbDefineMissingCopy',
  'dbRightsUndetermined',
]);

// 4T-002889 (Review Runde 1, Nr. 4): der Dokumentations-Block steht direkt über
// der Funktion, die er beschreibt.
/**
 * Der Fehlschlag-Code eines Workflow-Schritts zu einer Abweisung; die Texte
 * stehen unter `workflow.fehlschlag.<code>`.
 *
 * @param {object} urteil Abweisung aus der Prüfung.
 * @returns {{code: string, detail: {table: string, role: string}}}
 */
function eingriffsFehlschlag(urteil) {
  let code = 'dbRightsUndetermined';
  if (urteil.code === 'defineNichtErlaubt') {
    if (urteil.restfall) code = 'dbDefineMissingCopy';
    else if (urteil.art === 'steckbrief') code = 'dbDefineMissingDatabase';
    else code = 'dbDefineMissing';
  }
  return { code, detail: { table: urteil.tabelle || '', role: urteil.rolle || '' } };
}

/**
 * 4T-002949 (Story 4S-001088): Der Eingriffs-Schutz mit der Bereichs-Wurzel
 * des innersten Bereichs. Bei ineinander liegenden Bereichen gilt stets der
 * innerste unter den offenen Bereichen und der mitgegebenen Wurzel
 * (`wirksameBereichsWurzel`), je Datei; ein Ordner bekommt die Wurzel des
 * innersten Bereichs, der ihn enthält. Gegenstück zu `mitBereichsWurzel` im
 * Definitions-Schutz; die Aufrufer bleiben unverändert.
 *
 * @param {{pruefeDatei: Function, pruefeDateien: Function, pruefeOrdner: Function}} schutz
 * @param {() => string[]} offeneWurzeln Wurzeln der offenen Bereiche.
 * @returns {{pruefeDatei: Function, pruefeDateien: Function, pruefeOrdner: Function}}
 */
function eingriffMitWurzel(schutz, offeneWurzeln, optionen = {}) {
  // 4T-003401 (Antwort 209): an der wirksamen Wurzel, mit Warten auf den Index
  // des vorrangigen Bereichs und Rückfall wie im Definitions-Schutz.
  const frage = (pfad, gegeben, ruf) =>
    frageMitBereichsVorrang(ruf, offeneWurzeln, pfad, gegeben, optionen);
  return {
    pruefeDatei: ({ pfad, bereichsWurzel = null }) =>
      frage(pfad, bereichsWurzel, (w) => schutz.pruefeDatei({ pfad, bereichsWurzel: w })),
    // Je Datei mit ihrer eigenen Wurzel; die erste Abweisung gilt wie im Schutz.
    // Eine leere Liste urteilt der Schutz selbst, damit eine ausgeschaltete
    // Erweiterung auch hier «ausgeschaltet» meldet (Zweitblick 2026-12-22).
    async pruefeDateien({ pfade, bereichsWurzel = null }) {
      const liste = Array.isArray(pfade) ? pfade : [];
      if (liste.length === 0) return schutz.pruefeDateien({ pfade: [], bereichsWurzel });
      for (const pfad of liste) {
        const letztes = await frage(pfad, bereichsWurzel, (w) =>
          schutz.pruefeDateien({ pfade: [pfad], bereichsWurzel: w }),
        );
        if (letztes.abgewiesen || letztes.lage === 'ausgeschaltet') return letztes;
      }
      return { abgewiesen: false, lage: 'erlaubt' };
    },
    pruefeOrdner: ({ ordner, bereichsWurzel = null }) =>
      frage(ordner, bereichsWurzel, (w) => schutz.pruefeOrdner({ ordner, bereichsWurzel: w })),
  };
}

module.exports = {
  EINGRIFF_CODES,
  EINGRIFF_FEHLER,
  erzeugeEingriffsSchutz,
  eingriffMitWurzel,
  eingriffsText,
  eingriffsAbweisung,
  eingriffsFehlschlag,
};
