// 4T-002539 (Epic 3E-000267, F2 A, F3 B, F5 A, O16; E-D): Der Weg «Als
// Schema-Änderung ausführen» der Rückfrage beim Speichern einer im Text
// geänderten Tabellen-Definition.
//
// **Ausführbar** ist eine Text-Änderung (O16, N1 vom 2026-11-06), wenn sie genau
// eine erkannte Änderung der Arten Umsortieren, Umbenennen, Löschen oder
// Hinzufügen ist, Körper und übrige Angaben des Dateikopfs dem gespeicherten
// Stand gleichen und die Planung des Schema-Auftrags auf dem gespeicherten Stand
// (a) genau die Definition des Editors ergibt (stabile Form ohne `lastId` und
// `schemaSteps`; dann darf `sonstige` zutreffen, weil die Planung es vollständig
// erklärt: Der Anwender hat `key`, `display` oder Regeln selbst mitgezogen), oder
// (b) `sonstige` nicht zutrifft und die Feld-Liste der Planung der des Editors
// genau gleicht (dann weicht die Planung allein in den Angaben des Behälters ab,
// die der Auftrag nach S5 selbst mitzieht oder entfallen lässt; die Vorschau
// nennt sie). Die Regel «ein Speichern, ein Auftrag, ganz oder gar nicht» hält
// die Zusage von S1; eine Folge mehrerer Aufträge könnte nach dem ersten anhalten.
//
// **Ablauf.** Die Prüfung läuft vor der Rückfrage über die Vorschau des
// Auftrags, die nichts schreibt; ihr Ergebnis trägt die Zahlen des zweiten
// Fensters. Nach der Wahl zeigt dieses Fenster die Vorschau in Worten mit den
// Wahlmöglichkeiten des geführten Wegs für die Art; danach läuft der Auftrag.
// Er ersetzt bewusst den ungespeicherten Stand genau dieser einen Datei
// (`ersetzt`); jede andere Datei mit ungespeichertem Stand weist er weiter ab.
// Beleg und Schema-Schritt entstehen im Auftrag wie auf dem geführten Weg.
//
// **Texte** in den Worten des geführten Wegs (`database.fields.*`), dazu die
// eigenen des Text-Wegs (`database.textChange.*`).
'use strict';

const path = require('node:path');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter');
const { DB_SCHEMA_STEPS_KEY } = require('../../shared/database/schema-schritte.js');
const { frischerDateizugriff } = require('../documents/frisch-lesen.js');
const { readStateForSave } = require('../documents/document-parts-io.js');
const { stabil } = require('./definitions-schutz.js');

const ARTEN = new Set(['moveField', 'renameField', 'deleteField', 'addField']);
const GRUENDE = Object.freeze({
  mehrere: 'mehrere',
  daneben: 'daneben',
  nichtGenau: 'nichtGenau',
  abgewiesen: 'abgewiesen',
});
const PRAEFIX = 'database.textChange.';
const FELDER = 'database.fields.';

function ersetze(text, werte) {
  let s = String(text);
  for (const [name, wert] of Object.entries(werte || {}))
    s = s.split(`{${name}}`).join(String(wert == null ? '' : wert));
  return s;
}

const zahl = (key, n) => key + (n === 1 ? '.one' : '.other');

function ohne(objekt, schluessel) {
  const rest = { ...(objekt || {}) };
  for (const s of schluessel) delete rest[s];
  return rest;
}

function lf(text) {
  return String(text).replace(/\r\n/g, '\n');
}

// Die Definition in der stabilen Form, ohne die Angaben, die die Anwendung führt.
function definitionsForm(text) {
  if (typeof text !== 'string') return null;
  const fm = extractFrontmatter(lf(text));
  const b = fm.data && fm.data[DB_TABLE_KEY];
  return b && typeof b === 'object' ? stabil(ohne(b, ['lastId', DB_SCHEMA_STEPS_KEY])) : null;
}

// N1: allein die Feld-Liste in der stabilen Form.
function felderForm(text) {
  if (typeof text !== 'string') return null;
  const b = extractFrontmatter(lf(text)).data;
  const behaelter = b && b[DB_TABLE_KEY];
  return behaelter && typeof behaelter === 'object' ? stabil(behaelter.fields) : null;
}

// Der Auftrags-Schritt aus der erkannten Änderung (Gestalt der Naht).
function auftragsSchritt(aenderung) {
  const a = aenderung.angaben || {};
  if (aenderung.art === 'renameField')
    return { art: aenderung.art, name: a.feld, neuerName: a.neu };
  if (aenderung.art === 'deleteField') return { art: aenderung.art, name: a.feld };
  if (aenderung.art === 'moveField') return { art: aenderung.art, reihenfolge: a.reihenfolge };
  return { art: aenderung.art, eintrag: a.feld, stelle: a.stelle };
}

/**
 * Die reine Vorprüfung ohne Planung: eine Änderung, ausführbare Art, nichts daneben.
 *
 * @param {string} alterText Der gespeicherte Stand.
 * @param {string} neuerText Der Stand des Editors.
 * @param {object|null} erkennung Ergebnis von `erkenneTextAenderungen`.
 * @returns {{ok: true, aenderung: object, schritt: object}|{ok: false, grund: string}}
 */
function vorpruefung(alterText, neuerText, erkennung) {
  const liste = erkennung && Array.isArray(erkennung.aenderungen) ? erkennung.aenderungen : [];
  if (liste.length > 1) return { ok: false, grund: GRUENDE.mehrere };
  if (liste.length !== 1 || !ARTEN.has(liste[0].art))
    return { ok: false, grund: GRUENDE.nichtGenau };
  const alt = extractFrontmatter(lf(alterText));
  const neu = extractFrontmatter(lf(neuerText));
  // N1: `sonstige` sperrt nicht für sich allein; die Planung muss es erklären (`pruefe`).
  if (
    alt.body !== neu.body ||
    stabil(ohne(alt.data, [DB_TABLE_KEY])) !== stabil(ohne(neu.data, [DB_TABLE_KEY]))
  )
    return { ok: false, grund: GRUENDE.daneben };
  return {
    ok: true,
    aenderung: liste[0],
    schritt: auftragsSchritt(liste[0]),
    sonstige: erkennung.sonstige === true,
  };
}

/**
 * Baut den Weg «Als Schema-Änderung ausführen».
 *
 * @param {object} deps
 * @param {{vorschau: Function, fuehreAus: Function}} [deps.schemaAuftrag] Ohne ihn
 *   wird der Weg nicht angeboten.
 * @param {Function} deps.frage Das Meldungs-Fenster.
 * @param {Function} deps.t Übersetzung im Fenster.
 * @param {object} [deps.fsp] Dateizugriff, Rückfall für den neuen Stand.
 * @param {Function} [deps.leseStand] N3: Lese-Weg des Speicherns (`readStateForSave`),
 *   der eine geteilte Tabelle zusammengesetzt liefert.
 * @returns {{pruefe: Function, grundText: Function, fuehreAus: Function}}
 */
function erzeugeTextAusfuehrung({ schemaAuftrag, frage, t, fsp, leseStand }) {
  const zugriff = fsp || frischerDateizugriff;
  const liesStand = typeof leseStand === 'function' ? leseStand : readStateForSave;
  const verfuegbar =
    !!schemaAuftrag &&
    typeof schemaAuftrag.vorschau === 'function' &&
    typeof schemaAuftrag.fuehreAus === 'function';

  // Der Satz einer Abweisung in den Worten des geführten Wegs.
  function abweisungsText(fenster, antwort, wurzel) {
    const a = antwort && typeof antwort === 'object' ? antwort : {};
    const key = `${FELDER}error.${a.code}`;
    const roh = t(fenster, key);
    const k = a.konflikt || {};
    const rel = (p) => (wurzel && path.isAbsolute(p) ? path.relative(wurzel, p) : p);
    return ersetze(roh === key ? t(fenster, `${FELDER}error.other`) : roh, {
      feld: a.feld || '',
      dateien: Array.isArray(a.dateien) ? a.dateien.map(rel).join(', ') : '',
      angaben: Array.isArray(a.hinweise) ? a.hinweise.join(', ') : '',
      benutzer: k.benutzer || '?',
      rechner: k.rechner || '?',
      zeitpunkt: k.zeitpunkt || '?',
    });
  }

  /**
   * Ist die Änderung ausführbar? null, wenn der Weg nicht angeboten wird.
   *
   * @returns {Promise<null|{ok: boolean, grund?: string, antwort?: object}>}
   */
  async function pruefe({ pfad, wurzel, alterText, neuerText, erkennung, merkeSchreiben }) {
    if (!verfuegbar || typeof wurzel !== 'string' || typeof alterText !== 'string') return null;
    const vor = vorpruefung(alterText, neuerText, erkennung);
    if (!vor.ok) return vor;
    let vorschau;
    try {
      vorschau = await schemaAuftrag.vorschau(
        wurzel,
        { tabelle: pfad, schritt: vor.schritt },
        { ersetzt: pfad },
      );
    } catch (err) {
      vorschau = { ok: false, code: 'schemaUnerwartet', grund: String(err) };
    }
    if (!vorschau || vorschau.ok !== true)
      return { ok: false, grund: GRUENDE.abgewiesen, antwort: vorschau, wurzel };
    // N1: (a) die Planung gleicht dem Editor genau, oder (b) ohne `sonstige` gleicht
    // die Feld-Liste, und der Rest sind die Angaben, die der Auftrag mitzieht.
    const geplant = definitionsForm(vorschau.kopfText);
    const genau = geplant !== null && geplant === definitionsForm(neuerText);
    const mitgezogen =
      !genau &&
      !vor.sonstige &&
      geplant !== null &&
      felderForm(vorschau.kopfText) === felderForm(neuerText);
    if (!genau && !mitgezogen)
      return { ok: false, grund: vor.sonstige ? GRUENDE.daneben : GRUENDE.nichtGenau };
    return { ...vor, vorschau, wurzel, pfad, merke: merkeSchreiben };
  }

  // Der Satz, warum nicht ausgeführt werden kann.
  function grundText(fenster, pruefung) {
    if (pruefung.grund === GRUENDE.abgewiesen)
      return abweisungsText(fenster, pruefung.antwort, pruefung.wurzel);
    return t(fenster, `${PRAEFIX}notExecutable.${pruefung.grund}`);
  }

  // Die Zeilen der Vorschau in Worten, mit den Zahlen des Auftrags.
  function vorschauZeilen(tt, p) {
    const v = p.vorschau;
    const rel = (d) => (path.isAbsolute(d) ? path.relative(p.wurzel, d) : d);
    const dateien = Array.isArray(v.dateien) ? v.dateien : [];
    const n = v.datensaetze || 0;
    const zeilen = [ersetze(tt(zahl(`${FELDER}preview.records`, n)), { n })];
    zeilen.push(
      dateien.length > 0
        ? ersetze(tt(`${FELDER}preview.files`), { dateien: dateien.join(', ') })
        : tt(`${FELDER}preview.noFiles`),
    );
    const art = p.schritt.art;
    if (art === 'renameField' || art === 'deleteField') {
      const unter = art === 'renameField' ? 'rename' : 'delete';
      if (art === 'deleteField') {
        const w = (v.loeschen && v.loeschen.werte) || 0;
        zeilen.push(
          w > 0
            ? ersetze(tt(zahl(`${FELDER}delete.values`, w)), { n: w })
            : tt(`${FELDER}delete.noValues`),
        );
        if (v.loeschen && v.loeschen.schluessel) zeilen.push(tt(`${FELDER}delete.key`));
        if (v.loeschen && v.loeschen.anzeige) zeilen.push(tt(`${FELDER}delete.display`));
        // N1 (b): die übrigen entfallenden Angaben der Definition, wie der geführte Weg.
        const uebrige = ((v.loeschen && v.loeschen.entfallen) || []).filter(
          (e) => e !== 'key' && e !== 'display',
        );
        if (uebrige.length > 0)
          zeilen.push(ersetze(tt(`${FELDER}delete.dropped`), { angaben: uebrige.join(', ') }));
      }
      if (v.kartei) {
        const k = v.karteikarten || 0;
        zeilen.push(ersetze(tt(zahl(`${FELDER}${unter}.cards`, k)), { n: k }));
      }
      // Beim Löschen nennen die Sätze oben die Angaben der eigenen Definition.
      const stellen = (Array.isArray(v.fundstellen) ? v.fundstellen : []).filter(
        (s) => art === 'renameField' || s.art !== 'definition',
      );
      if (stellen.length > 0) {
        zeilen.push(
          ersetze(tt(zahl(`${FELDER}${unter}.places`, stellen.length)), { n: stellen.length }),
        );
        // N1 (b): Mit der Angabe (etwa `key`, `display`) wird sichtbar, was mitgezogen wird.
        for (const s of stellen) {
          const angabe = s.angabe || s.feld;
          zeilen.push(`- ${rel(String(s.datei || ''))}${angabe ? `: ${angabe}` : ''}`);
        }
      } else zeilen.push(tt(`${FELDER}${unter}.noPlaces`));
    }
    if (art === 'addField' && v.vorgabeAngebot)
      zeilen.push(ersetze(tt(zahl(`${PRAEFIX}preview.defaultNote`, n)), { n }));
    else if (art === 'addField' && v.kartei) zeilen.push(tt(`${FELDER}preview.cardsUntouched`));
    if (v.neuRegelwidrig > 0)
      zeilen.push(
        ersetze(tt(zahl(`${FELDER}preview.newlyInvalid`, v.neuRegelwidrig)), {
          n: v.neuRegelwidrig,
        }),
      );
    return zeilen;
  }

  /**
   * Zeigt die Vorschau, führt nach der Bestätigung aus und liest den neuen Stand.
   *
   * @param {object|null} fenster
   * @param {object} p Ergebnis von `pruefe` mit `ok: true`.
   * @param {string} zeile Die Zeile der Änderung in Worten.
   * @returns {Promise<{lage: 'abgebrochen'}|{lage: 'ausgefuehrt', content: string,
   *   schritt?: number}|{lage: 'abgewiesen', fehler: string}>}
   */
  async function fuehreAus(fenster, p, zeile) {
    const tt = (key) => t(fenster, key);
    const mitVorgabe = p.schritt.art === 'addField' && p.vorschau.vorgabeAngebot === true;
    const wege = mitVorgabe
      ? ['mitVorgabe', 'ohneVorgabe', 'abbrechen']
      : ['ausfuehren', 'abbrechen'];
    const texte = {
      mitVorgabe: tt(`${PRAEFIX}preview.withDefault`),
      ohneVorgabe: tt(`${PRAEFIX}preview.withoutDefault`),
      ausfuehren: tt(`${FELDER}confirm`),
      abbrechen: tt(`${FELDER}cancel`),
    };
    const abbrechen = wege.indexOf('abbrechen');
    const antwort = await frage(fenster, {
      type: 'question',
      title: tt(`${PRAEFIX}preview.title`),
      message: zeile,
      detail: vorschauZeilen(tt, p).join('\n'),
      buttons: wege.map((w) => texte[w]),
      defaultId: abbrechen,
      cancelId: abbrechen,
      noLink: true,
    });
    const gewaehlt = wege[antwort && Number.isInteger(antwort.response) ? antwort.response : -1];
    if (!gewaehlt || gewaehlt === 'abbrechen') return { lage: 'abgebrochen' };
    let ergebnis;
    try {
      ergebnis = await schemaAuftrag.fuehreAus(
        p.wurzel,
        { tabelle: p.pfad, schritt: p.schritt, vorgabeUebernehmen: gewaehlt === 'mitVorgabe' },
        { ersetzt: p.pfad, merke: p.merke },
      );
    } catch (err) {
      ergebnis = { ok: false, code: 'schemaUnerwartet', grund: String(err) };
    }
    if (!ergebnis || ergebnis.ok !== true)
      return { lage: 'abgewiesen', fehler: abweisungsText(fenster, ergebnis, p.wurzel) };
    // N3: der neue Stand auf demselben Lese-Weg wie beim Speichern, bei einer
    // geteilten Tabelle also zusammengesetzt aus allen Teilen, wie der Reiter ihn hält.
    const stand = await liesStand(p.pfad);
    const content = lf(stand.ok ? stand.text : await zugriff.readFile(p.pfad, 'utf8'));
    return { lage: 'ausgefuehrt', content, schritt: ergebnis.schritt };
  }

  return { pruefe, grundText, fuehreAus };
}

module.exports = { erzeugeTextAusfuehrung, vorpruefung, AUSFUEHR_GRUENDE: GRUENDE };
