// 4T-002310 (Epic 3E-000263, F3 A, S1, S5, S6): Der Schutz der Definition beim
// Schreiben einer ganzen Datei als Text.
//
// **Warum hier und nicht an der Schreib-Schnittstelle.** Die Definition einer
// Tabelle und der Steckbrief der Datenbank haben keinen Schreibweg über die
// Schnittstelle; sie werden im Editor als Text gespeichert (`file:save`, auch
// unter neuem Namen über `file:saveAs`) oder von Suchen und Ersetzen im Bereich
// in Menge umgeschrieben (`areaReplace:run`). Alle drei Wege rufen diese eine
// Prüfung, bevor sie schreiben. Ein Schutz, der am Einzel-Speichern greift und
// an der Massen-Ersetzung oder am Speichern unter nicht, wäre eine Lücke.
//
// **Was als Definition gilt** (S5): der Behälter `db-table` einer
// Tabellen-Datei und der Behälter `db-database` des Steckbriefs, jeweils als
// Ganzes. Datensatz-Block, Prosa-Teil und Frontmatter-Schlüssel außerhalb des
// Behälters gehören nicht dazu; Masken- und Abfrage-Dateien ebenso wenig.
// **Ausgenommen ist der Hochwasserstand `lastId`** (Entscheidung der Sitzung vom
// 2026-10-18): Ihn führt die Anwendung, wenn sie Kennungen vergibt, nicht der
// Autor der Definition. Er fällt auf beiden Seiten aus dem Vergleich; sonst wiese
// der Schutz ein Speichern ab, nur weil die Schnittstelle inzwischen eine Kennung
// gezogen hat.
// **Ebenso ausgenommen sind Kennung und Stand des Pakets**, die Angaben `id` und
// `revision` im Unter-Behälter `package` des Behälters `db-database`, und nur
// diese zwei (4T-002769, Entwurfs-Entscheidung A5 der
// steuernden Sitzung vom 2026-11-21, von der Steuerung angenommen): Auch sie
// führt die Anwendung, wenn sie die Datenbank als Paket ausgibt, nicht der
// Autor der Definition. Der Unter-Behälter fällt auf beiden Seiten aus dem
// Vergleich; sonst wiese der Schutz ein späteres Speichern des Steckbriefs ab,
// nur weil inzwischen ausgegeben wurde, und das Ausgeben bräuchte eine eigene
// Erlaubnis. Eine Änderung, die daneben etwas anderes am Steckbrief ändert,
// bleibt eine Änderung der Definition.
//
// **Verglichen wird der ausgelegte Behälter, nicht der Text.** Beide Stände
// werden mit derselben YAML-Auslegung gelesen wie überall in der Anwendung
// (`extractFrontmatter`, JSON-Schema) und über eine stabile Form mit sortierten
// Schlüsseln verglichen. Eine Umformatierung, andere Anführungszeichen oder eine
// andere Reihenfolge der Schlüssel zählen damit nicht als Änderung; die
// Reihenfolge in Listen zählt, weil die Reihenfolge der Felder die Spalten der
// Datensätze bestimmt. Gegenüber der Rückgabe von `parseTableDefinition` hat
// die rohe Auslegung zwei Vorzüge: Sie erfasst auch Angaben, die der Parser
// (noch) nicht kennt oder verwirft und die eine spätere Stufe wirksam machte,
// und sie besteht allein aus JSON-Werten, ohne übersetzte Ausdrücke.
//
// **Unverändert heißt frei, ohne die Rechte zu lesen** (Story AK4). Erst eine
// geänderte Definition fragt die Erlaubnis-Menge der eigenen Rolle über
// dieselbe Auflösung wie die Schnittstelle (`rechteZumSchreiben`): Eine
// Tabellen-Datei verlangt `define` an ihrer Tabelle, der Steckbrief `define` an
// allen Tabellen der Datenbank. Ohne geltende Rolle ist alles erlaubt (E12.5);
// ist die Erlaubnis-Menge nicht bestimmbar, wird abgewiesen (fail closed, wie
// an der Schnittstelle nach der Entscheidung der Sitzung vom 2026-10-18).
//
// **Die Rechte kommen aus dem gespeicherten Stand.** Die Sicht wird ohne die
// Puffer offener Reiter gefragt: Ein ungespeicherter, gerade unlesbarer
// Steckbrief verlöre im Puffer seine Marke, und die Datenbank erschiene dann
// ohne Rollen. Eine neue Tabelle, die der Index noch nicht kennt, wird als
// zusätzlicher Name aufgelöst, damit eine Rolle mit `define` an allen Tabellen
// sie anlegen darf.
//
// **Ein Kopf, den der Index nicht mehr ganz auswertet, gilt als Änderung**
// (4T-003584). Die Grenze liegt beim Index (`zeilenMarken`). Was er darüber an den
// Zeilen des alten oder des neuen Stands erkennt, zählt als geänderte Definition,
// auch in einem Dokument, das sonst keine trägt. Die Regel steht allein hier und
// nicht in `vergleicheDefinition`: Der Beleg, die Rückfrage und das Urteil der
// Workflows fragen dort nach einer Änderung des Inhalts.
//
// **Der Schutz vergleicht in beiden Lesarten des Dateikopfs** (4T-003598): in der
// Lesart der Anzeige (`extractFrontmatter`) und in der des Index
// (`frontmatterBodyStart`). Ändert sich eine Definition in einer von beiden, gilt
// sie als geändert. Auch diese Regel steht allein hier, aus demselben Grund.
//
// Im Aus-Zustand der Erweiterung «Datenbank» prüft das Modul nichts (S11).
'use strict';

// 4T-002879: Der Satz einer Abweisung liegt im geteilten Modul, damit ihn auch
// ein Fenster bilden kann; hier unverändert weitergereicht. Dort liegt auch die
// Meldungs-Auswahl aus 4T-002931 (`schutzMeldung`), samt dem Fall mehrerer
// Steckbriefe.
const { abweisungsText, schutzMeldung } = require('../../shared/database/abweisungs-text');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter');
const { frontmatterGrenze } = require('../../shared/markdown/frontmatter-grenze');
const { frontmatterBodyStart } = require('../../shared/markdown/link-scan');
const {
  DB_TABLE_KEY,
  DB_DATABASE_KEY,
  datenbankMarken,
} = require('../../shared/database/behaelter');
const { tabellenName } = require('./table-catalog.js');
const { zeilenMarken } = require('../index/parse.js');
const { wirksameBereichsWurzel, bisherigeBereichsWurzel } = require('../area/area-path');
// 4T-002769 (A5): der Name des Unter-Behälters, an seiner einen Stelle.
const {
  PAKET_KEY,
  PAKET_ID_KEY,
  PAKET_REVISION_KEY,
} = require('../../shared/database/paket-steckbrief.js');

const istObjekt = (wert) => !!wert && typeof wert === 'object' && !Array.isArray(wert);

// Platzhalter in der stabilen Form: ein fehlender Behälter und ein Frontmatter,
// das sich nicht auslegen lässt, sind zwei verschiedene Stände und keiner
// gleicht einem Behälter, den die Datei tatsächlich trägt.
const FEHLT = '\u0000fehlt';
const UNLESBAR = '\u0000unlesbar';

// Stabile Form eines JSON-Werts: Schlüssel sortiert, Listen in ihrer Reihenfolge.
function stabil(wert) {
  if (Array.isArray(wert)) return `[${wert.map(stabil).join(',')}]`;
  if (wert && typeof wert === 'object') {
    const teile = Object.keys(wert)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stabil(wert[k])}`);
    return `{${teile.join(',')}}`;
  }
  return wert === undefined ? JSON.stringify(FEHLT) : JSON.stringify(wert);
}

// BOM als Escape-Form wie in index-views.js, kein unsichtbares Zeichen im Quelltext.
const BOM_RE = new RegExp('^\uFEFF');

// Frontmatter eines Textes; ein fehlender Text (neue Datei) hat keines.
function frontmatterVon(text) {
  if (typeof text !== 'string') return { data: null, lesbar: true };
  const fm = extractFrontmatter(text.replace(BOM_RE, ''));
  return { data: fm.parseError ? null : fm.data, lesbar: !fm.parseError };
}

// 4T-003598: Der Text, wie er gespeichert und danach vom Index gelesen wird: durch
// dieselbe UTF-8-Kodierung, mit der `schreibeSchattenkopie` ihn schreibt.
const wieGespeichert = (text) =>
  typeof text === 'string' ? Buffer.from(text, 'utf8').toString('utf8') : text;

// 4T-003598: Derselbe Kopf in der Lesart des Index, mit dessen Zerlegung in Zeilen
// und dessen Bestimmung des Kopf-Endes (`parseContent` in index/parse.js). Der Index
// endet nie hinter `frontmatterGrenze`, deshalb wird nur der Text bis dorthin zerlegt.
function frontmatterDesIndex(text) {
  if (typeof text !== 'string') return frontmatterVon(null);
  const roh = text.replace(BOM_RE, '');
  if (!roh.startsWith('---')) return frontmatterVon(null);
  const grenze = frontmatterGrenze(roh);
  const zeilen = (grenze ? roh.slice(0, grenze.ende) : roh).split(/\r?\n/);
  const rumpfAb = frontmatterBodyStart(zeilen);
  if (rumpfAb === 0) return frontmatterVon(null);
  return frontmatterVon(['---', ...zeilen.slice(1, rumpfAb - 1), '---', ''].join('\n'));
}

function behaelterForm(fm, schluessel) {
  if (!fm.lesbar) return UNLESBAR;
  if (!fm.data || fm.data[schluessel] === undefined) return FEHLT;
  const wert = fm.data[schluessel];
  if (schluessel === DB_TABLE_KEY && wert && typeof wert === 'object' && !Array.isArray(wert)) {
    const { lastId: _hochwasser, ...definition } = wert;
    return stabil(definition);
  }
  // 4T-002769 (A5): Kennung und Stand des Pakets führt die Anwendung. Ausgenommen
  // sind allein diese zwei Angaben; jede andere Angabe unter `package` bleibt
  // Teil der Definition, damit die Ausnahme nicht still mitwächst.
  // Zweitblick Runde 2 zum Anschluss W22: Die Zeile `package:` ohne Angaben
  // darunter liest sich als `null` und gilt wie der leere Unter-Behälter. Sonst
  // wäre das erste Eintragen von Kennung und Stand in einen solchen Steckbrief
  // eine Änderung der Definition und scheiterte an einer Rolle ohne `define`.
  if (
    schluessel === DB_DATABASE_KEY &&
    istObjekt(wert) &&
    (istObjekt(wert[PAKET_KEY]) || wert[PAKET_KEY] === null)
  ) {
    const {
      [PAKET_ID_KEY]: _kennung,
      [PAKET_REVISION_KEY]: _stand,
      ...uebrigesPaket
    } = wert[PAKET_KEY] || {};
    const { [PAKET_KEY]: _paket, ...steckbrief } = wert;
    if (Object.keys(uebrigesPaket).length > 0) steckbrief[PAKET_KEY] = uebrigesPaket;
    return stabil(steckbrief);
  }
  return stabil(wert);
}

/**
 * Welche Definitionen trägt die Datei vor oder nach der Änderung, und haben
 * sie sich geändert? Reine Funktion, ohne Rechte.
 *
 * @param {string|null} alterText Gespeicherter Stand (null bei neuer Datei).
 * @param {string} neuerText Der Stand, der geschrieben werden soll.
 * @param {(text: string|null) => {data: object|null, lesbar: boolean}} [lesart]
 *   Liest den Dateikopf eines Stands.
 * @returns {{tabelle: boolean, steckbrief: boolean, tabelleGeaendert: boolean,
 *   steckbriefGeaendert: boolean}} `tabelle` und `steckbrief` sagen, ob einer
 *   der beiden Stände die Marke trägt.
 */
function vergleicheDefinition(alterText, neuerText, lesart = frontmatterVon) {
  const alt = lesart(alterText);
  const neu = lesart(neuerText);
  const marken = new Set([...datenbankMarken(alt.data), ...datenbankMarken(neu.data)]);
  const tabelle = marken.has('table');
  const steckbrief = marken.has('database');
  return {
    tabelle,
    steckbrief,
    tabelleGeaendert:
      tabelle && behaelterForm(alt, DB_TABLE_KEY) !== behaelterForm(neu, DB_TABLE_KEY),
    steckbriefGeaendert:
      steckbrief && behaelterForm(alt, DB_DATABASE_KEY) !== behaelterForm(neu, DB_DATABASE_KEY),
  };
}

// Die Erlaubnis `define` an einer Tabelle, ohne Rücksicht auf die Schreibung
// des Namens wie in `rechte.js`; eine Tabelle, die die Menge nicht kennt, hat
// keine Erlaubnis.
function darfDefinieren(rechte, name) {
  const klein = String(name).toLowerCase();
  const treffer = Object.keys(rechte || {}).find((n) => n.toLowerCase() === klein);
  return treffer !== undefined && !!rechte[treffer] && rechte[treffer].define === true;
}

/**
 * Baut die Prüfung der Verdrahtung.
 *
 * @param {object} deps Nähte.
 * @param {(pfad: string, bereichsWurzel: string|null) => {status: string,
 *   meta: object|null}} deps.tabellenSicht Die Sicht des Index zur Datei, ohne
 *   Puffer; liefert die Wurzel der Datenbank in `meta.wurzel`.
 * @param {(wurzel: string, optionen: {zusatzNamen: string[]}) => Promise<object>}
 *   deps.rechteFuer Die Rechte-Funktion (`erzeugeRechteFuer`).
 * @param {() => boolean} deps.erweiterungAktiv Schalter der Erweiterung «Datenbank».
 * @returns {(auftrag: {pfad: string, bereichsWurzel?: string|null,
 *   alterText: string|null, neuerText: string}) => Promise<object>} Liefert
 *   `{ abgewiesen: false, lage }` oder `{ abgewiesen: true, code, art, tabelle,
 *   rolle?, grund? }`.
 */
function erzeugeDefinitionsSchutz({ tabellenSicht, rechteFuer, erweiterungAktiv }) {
  if (typeof tabellenSicht !== 'function' || typeof rechteFuer !== 'function')
    throw new TypeError('erzeugeDefinitionsSchutz: tabellenSicht und rechteFuer sind Pflicht');
  return async function pruefeDefinitionsSchutz({
    pfad,
    bereichsWurzel = null,
    alterText,
    neuerText: uebergeben,
  }) {
    if (typeof erweiterungAktiv === 'function' && !erweiterungAktiv())
      return { abgewiesen: false, lage: 'ausgeschaltet' };
    const neuerText = wieGespeichert(uebergeben);
    const v = vergleicheDefinition(alterText, neuerText);
    const imIndex = vergleicheDefinition(alterText, neuerText, frontmatterDesIndex);
    for (const angabe of Object.keys(v)) v[angabe] = v[angabe] || imIndex[angabe];
    const zeilenNeu = zeilenMarken(neuerText);
    if (zeilenNeu) {
      v.tabelleGeaendert = v.tabelle;
      v.steckbriefGeaendert = v.steckbrief;
    }
    const zeilen = new Set([...(zeilenMarken(alterText) || []), ...(zeilenNeu || [])]);
    if (zeilen.has('table')) v.tabelle = v.tabelleGeaendert = true;
    if (zeilen.has('database')) v.steckbrief = v.steckbriefGeaendert = true;
    if (!v.tabelle && !v.steckbrief) return { abgewiesen: false, lage: 'keineDefinition' };
    if (!v.tabelleGeaendert && !v.steckbriefGeaendert)
      return { abgewiesen: false, lage: 'unveraendert' };

    const art = v.steckbriefGeaendert ? 'steckbrief' : 'tabelle';
    const eigene = v.tabelle ? tabellenName(pfad) : null;
    const lage = tabellenSicht(pfad, bereichsWurzel) || {};
    const wurzel = lage.meta && typeof lage.meta.wurzel === 'string' ? lage.meta.wurzel : null;
    let antwort;
    if (lage.status !== 'ready' || !wurzel) {
      antwort = { status: typeof lage.status === 'string' ? lage.status : 'unavailable' };
    } else {
      antwort = await rechteFuer(wurzel, { zusatzNamen: eigene ? [eigene] : [] });
    }
    if (!antwort || antwort.status !== 'ready' || !antwort.rechte) {
      const grund =
        antwort && typeof antwort.status === 'string' ? antwort.status : 'antwortUngueltig';
      const urteil = {
        abgewiesen: true,
        code: 'defineRechteNichtBestimmbar',
        art,
        tabelle: eigene,
        grund,
      };
      // 4T-002931 (Story 4S-001267): Bei mehreren Steckbriefen reisen ihre Pfade
      // mit, damit die Meldung sie nennen kann; geprüft und abgewiesen wird wie
      // bei jedem anderen nicht bestimmbaren Zustand.
      if (Array.isArray(antwort && antwort.steckbriefe))
        urteil.steckbriefe = [...antwort.steckbriefe];
      return urteil;
    }
    if (typeof antwort.rolle !== 'string') return { abgewiesen: false, lage: 'keineRolle' };

    // Zuerst die eigene Tabelle, danach beim Steckbrief alle übrigen in fester
    // Reihenfolge, damit die Meldung bei gleichem Stand dieselbe Tabelle nennt.
    const pflicht = [];
    if (v.tabelleGeaendert || (v.steckbriefGeaendert && eigene)) pflicht.push(eigene);
    if (v.steckbriefGeaendert) pflicht.push(...Object.keys(antwort.rechte).sort());
    const fehlt = pflicht.find((name) => name !== null && !darfDefinieren(antwort.rechte, name));
    if (fehlt !== undefined)
      return {
        abgewiesen: true,
        code: 'defineNichtErlaubt',
        art,
        tabelle: fehlt,
        rolle: antwort.rolle,
      };
    return { abgewiesen: false, lage: 'erlaubt' };
  };
}

/**
 * 4T-002878 (Epic 3E-000451): Der Schutz für Aufrufer ohne Fenster, etwa den
 * zentralen Schreib-Baustein. Fehlt die Bereichs-Wurzel, ergänzt er die des
 * innersten offenen Bereichs, der die Datei enthält. Ohne sie nähme die Sicht
 * den Ordner der Datei, fände dort keinen Index und wiese jede geänderte
 * Definition einer Tabelle in einem Unterordner ab.
 *
 * 4T-002949 (Story 4S-001088): Bei ineinander liegenden Bereichen gilt stets
 * der innerste unter den offenen Bereichen und der mitgegebenen Wurzel
 * (`wirksameBereichsWurzel`); seither umschließt er auch den Schutz, den die
 * Kanäle mit Fenster und die Workflow-Schritte bekommen.
 *
 * @param {Function} schutz Schutz aus `erzeugeDefinitionsSchutz`.
 * @param {() => string[]} offeneWurzeln Wurzeln der offenen Bereiche.
 * @returns {Function} Schutz mit derselben Schnittstelle.
 */
function mitBereichsWurzel(schutz, offeneWurzeln, optionen = {}) {
  return (auftrag) =>
    frageMitBereichsVorrang(
      (bereichsWurzel) => schutz({ ...auftrag, bereichsWurzel }),
      offeneWurzeln,
      auftrag.pfad,
      auftrag.bereichsWurzel,
      optionen,
    );
}

// 4T-003401 (Antwort 209 der Steuerung vom 2026-12-23): Frist und Takt des
// Wartens auf den Index des vorrangigen Bereichs, wie beim Ablegen
// (`database/neue-definition.js`).
const INDEX_FRIST_MS = 3000;
const INDEX_TAKT_MS = 25;
const WARTE_GRUENDE = new Set(['unavailable', 'indexing']);

function wartetAufIndex(urteil) {
  return (
    !!urteil &&
    urteil.abgewiesen === true &&
    urteil.code === 'defineRechteNichtBestimmbar' &&
    WARTE_GRUENDE.has(urteil.grund)
  );
}

/**
 * 4T-003401 (Antwort 209 der Steuerung vom 2026-12-23): Fragt einen Schutz an
 * der wirksamen Bereichs-Wurzel. Weicht sie von der bisherigen Regel ab, weil
 * die Datei in einem anderen offenen Bereich liegt als der mitgegebenen Wurzel,
 * und ist dessen Index noch nicht bereit, wird im Takt erneut gefragt; das
 * Einlesen hält die Bereichs-App seit dem Binden (`area/area-apps.js`). Bleibt
 * der Index bis zum Ablauf der Frist aus, gilt das Urteil der bisherigen
 * Regel, damit Speichern und Umbenennen nicht dort abgewiesen werden, wo bis
 * 1.166.1 entschieden wurde.
 *
 * @param {(bereichsWurzel: string|null) => Promise<object>} frage Ruft den Schutz.
 * @param {() => string[]} offeneWurzeln Wurzeln der offenen Bereiche.
 * @param {string} pfad Datei oder Ordner, über den geurteilt wird.
 * @param {string|null} gegeben Mitgegebene Bereichs-Wurzel.
 * @param {{fristMs?: number}} [optionen] Frist des Wartens, für die Prüfungen.
 * @returns {Promise<object>} Urteil des Schutzes.
 */
async function frageMitBereichsVorrang(frage, offeneWurzeln, pfad, gegeben, optionen = {}) {
  const offen = offeneWurzeln();
  const wurzel = wirksameBereichsWurzel(offen, pfad, gegeben);
  const bisher = bisherigeBereichsWurzel(offen, pfad, gegeben);
  let urteil = await frage(wurzel);
  if (wurzel === bisher || !wartetAufIndex(urteil)) return urteil;
  const frist = Number.isFinite(optionen.fristMs) ? optionen.fristMs : INDEX_FRIST_MS;
  const ende = Date.now() + frist;
  while (wartetAufIndex(urteil) && Date.now() < ende) {
    await new Promise((weiter) => setTimeout(weiter, INDEX_TAKT_MS));
    urteil = await frage(wurzel);
  }
  return wartetAufIndex(urteil) ? frage(bisher) : urteil;
}

// 4T-002400 (Epic 3E-000267, S7): Stabile Form und Lesung des Frontmatters
// gehen an den Erzeuger des Definitions-Belegs, damit die Einträge des Belegs
// nach demselben Maßstab entstehen wie der Vergleich hier; eine zweite Fassung
// der stabilen Form wäre eine zweite Antwort auf die Frage, was sich geändert hat.
module.exports = {
  erzeugeDefinitionsSchutz,
  mitBereichsWurzel,
  frageMitBereichsVorrang,
  vergleicheDefinition,
  abweisungsText,
  schutzMeldung,
  stabil,
  frontmatterVon,
};
