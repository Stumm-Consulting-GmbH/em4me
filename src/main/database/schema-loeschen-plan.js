// 4T-002537 (Epic 3E-000267, F8 B, S4, S5): Die Text-Arbeit des Löschens eines
// Feldes, als reine Funktionen ohne Dateizugriff.
//
// **Die eigene Definition** (S5). Mit dem Feld-Eintrag entfallen im selben
// Schritt alle Angaben, die das Feld nennen: der Schlüssel `key` (auch ein
// mehrteiliger, sobald ein Teil das Feld ist), die Anzeige-Form `display`, jede
// Datensatz-Regel unter `checks`, deren Ausdruck das Feld liest, die
// Bearbeitbarkeit `editable` der Tabelle und `editable` jedes übrigen Feldes,
// wenn ihr Ausdruck das Feld liest. Die Feld-Regel `check` des Feldes geht mit
// seinem Eintrag. Welche Angabe das Feld nennt, entscheidet dieselbe Lesart wie
// der Nachweis je Feld (`verwendung-feld.js`, Art `definition`).
//
// **Zeilenweise mit Gegenprobe** wie beim Umbenennen und beim Typ-Wechsel: Zuerst
// entsteht der erwartete Behälter `db-table` als Wert, danach der Text, aus dem
// allein ganze Zeilen entfernt werden (der Eintrag, die entfallenden Angaben und
// die entfallenden Regeln einer Liste). Der Parser des Dateikopfs muss aus dem
// neuen Text genau diesen Behälter, alle übrigen Angaben und den Körper
// unverändert lesen; sonst wird nicht geraten, sondern abgewiesen.
//
// **Zellen und Karteikarten** (Schritt 2). In der Tabellen-Form verliert jeder
// Datensatz aller Segmente die Zelle des Feldes, die folgenden rücken nach
// (`planeDatei`, dieselbe Zellen-Arbeit wie beim Umsortieren); kein Datensatz
// wechselt sein Segment, und die Lese-Hilfe `db-fields` jedes Folge-Segments wird
// nachgezogen (S4). In der Kartei-Form verliert jede Karteikarte, die die Angabe
// trägt, allein diese Angabe (`entferneDateikopfAngabe`); eine Karteikarte ohne
// sie wird nicht geschrieben.
//
// **Die Werte für den Beleg** (F8 B): je Datensatz mit gefülltem Wert dessen
// Kennung und der Zell-Text, so wie er vor dem Löschen gelesen wurde.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  parseTableDefinition,
  istKarteiForm,
} = require('../../shared/database/table-definition.js');
const { DB_TABLE_KEY, DB_RECORD_KEY } = require('../../shared/database/behaelter.js');
const { zellTexte } = require('../../shared/database/record-write.js');
const { datensatzRumpf } = require('../../shared/database/record-segment.js');
const { parseRecordBlock } = require('../../shared/database/record-block.js');
const { karteikartenWerte } = require('../../shared/database/karteikarte.js');
const { entferneDateikopfAngabe } = require('../../shared/database/karteikarte-schreiben.js');
const { feldBezuegeDesAusdrucks } = require('../../shared/database/feld-stellen.js');
const { definitionsEintraege } = require('./definitions-beleg.js');
const { stabil } = require('./definitions-schutz.js');
const { behaelterBereich, angabenIn } = require('./schema-umbenennen-plan.js');
const { eintragsAngaben } = require('./schema-typ-wechsel-plan.js');
const {
  SCHEMA_ARTEN,
  PLAN_CODES,
  feldListe,
  planeDatei,
  segmentLeseHilfe,
} = require('./schema-auftrag-plan.js');

// Sprachneutrale Codes; ohne «sperr» und «lock», weil der Sprach-Schlüssel den
// Code trägt (Wächter in `db-sperr-ordnername.test.js`).
const LOESCHEN_CODES = Object.freeze({
  einzigesFeld: 'schemaEinzigesFeld',
});

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function alsText(wert) {
  return typeof wert === 'string' && wert.trim() !== '' ? wert.trim() : null;
}

function ohneWagen(zeile) {
  return zeile.endsWith('\r') ? zeile.slice(0, -1) : zeile;
}

function tiefe(zeile) {
  return ohneWagen(zeile).match(/^[ \t]*/)[0].length;
}

/**
 * Prüft das Löschen eines Feldes gegen die Felder der Definition.
 *
 * @param {Array<{name: string}>} fields Die gelesenen Felder.
 * @param {{name: string}} schritt
 * @returns {{ok: true, feld: string, index: number}|{ok: false, code: string}}
 */
function pruefeLoeschen(fields, schritt) {
  const s = istObjekt(schritt) ? schritt : {};
  const name = alsText(s.name);
  const i =
    name === null ? -1 : fields.findIndex((f) => f.name.toLowerCase() === name.toLowerCase());
  if (i < 0) return abgewiesen(PLAN_CODES.feldUnbekannt, { feld: s.name || null });
  if (fields.length === 1) return abgewiesen(LOESCHEN_CODES.einzigesFeld, { feld: fields[i].name });
  return { ok: true, feld: fields[i].name, index: i };
}

// --- Der erwartete Behälter ---------------------------------------------------------------

// Liest eine Regel (Text oder Objekt mit `rule`) das Feld?
function nenntFeld(regel, klein) {
  const quelle = alsText(regel) || (istObjekt(regel) ? alsText(regel.rule) : null);
  const gelesen = quelle === null ? null : feldBezuegeDesAusdrucks(quelle);
  return !!gelesen && gelesen.bezuege.some((b) => b.name.toLowerCase() === klein);
}

// Der Behälter ohne das Feld und ohne die Angaben, die es nennen; dazu die Liste
// der entfallenden Angaben in der Schreibweise der Definition.
function erwarteterBehaelter(roh, klein) {
  const b = JSON.parse(JSON.stringify(roh));
  const gleich = (w) => alsText(w) !== null && alsText(w).toLowerCase() === klein;
  const entfallen = [];
  b.fields = b.fields.filter((e) => !(istObjekt(e) && gleich(e.name)));
  for (const e of b.fields)
    if (istObjekt(e) && e.editable !== undefined && nenntFeld(e.editable, klein)) {
      delete e.editable;
      entfallen.push(`${e.name}.editable`);
    }
  if (Array.isArray(b.key) ? b.key.some(gleich) : gleich(b.key)) {
    delete b.key;
    entfallen.push('key');
  }
  if (gleich(b.display)) {
    delete b.display;
    entfallen.push('display');
  }
  if (Array.isArray(b.checks)) {
    const bleiben = b.checks.filter((r, n) => {
      if (!nenntFeld(r, klein)) return true;
      entfallen.push(`checks.${n + 1}`);
      return false;
    });
    if (bleiben.length === 0) delete b.checks;
    else b.checks = bleiben;
  }
  if (b.editable !== undefined && nenntFeld(b.editable, klein)) {
    delete b.editable;
    entfallen.push('editable');
  }
  return { behaelter: b, entfallen };
}

// --- Die Zeilen ---------------------------------------------------------------------------

// Die Zeilen der entfallenden Regeln einer Liste `checks` in Block-Form; null,
// wenn die Liste in einer Zeile steht.
function regelZeilen(zeilen, angabe, roh, klein) {
  if (angabe.bis === angabe.von + 1) return null;
  const posten = [];
  let t = null;
  for (let i = angabe.von + 1; i < angabe.bis; i++) {
    const z = ohneWagen(zeilen[i]);
    if (z.trim() === '' || z.trim().startsWith('#')) continue;
    if (t === null) t = tiefe(z);
    if (tiefe(z) === t && /^\s*-(\s|$)/.test(z)) posten.push({ von: i, bis: angabe.bis });
    else if (tiefe(z) <= t || posten.length === 0) return null;
    if (posten.length > 1) posten[posten.length - 2].bis = posten[posten.length - 1].von;
  }
  if (posten.length !== roh.length) return null;
  return posten.filter((_p, n) => nenntFeld(roh[n], klein));
}

// Die zu entfernenden Zeilen-Bereiche; null, wenn der zeilenweise Weg eine Stelle
// nicht sicher trifft.
function zuEntfernen(zeilen, roh, j, erwartet, klein) {
  const liste = feldListe(zeilen);
  const bereich = behaelterBereich(zeilen);
  if (liste === null || bereich === null || liste.eintraege.length !== roh.fields.length)
    return null;
  const bereiche = [liste.eintraege[j]];
  roh.fields.forEach((e, n) => {
    if (n === j || !istObjekt(e) || !erwartet.entfallen.includes(`${e.name}.editable`)) return;
    const gelesen = eintragsAngaben(zeilen, liste.eintraege[n]);
    const angabe = gelesen && gelesen.angaben.find((a) => a.name === 'editable');
    bereiche.push(angabe && !angabe.kopf ? angabe : null);
  });
  for (const angabe of angabenIn(zeilen, bereich.von, bereich.bis)) {
    const weg = (n) => erwartet.entfallen.includes(n);
    if (['key', 'display', 'editable'].includes(angabe.name) && weg(angabe.name))
      bereiche.push(angabe);
    else if (angabe.name === 'checks' && Array.isArray(roh.checks)) {
      if (!erwartet.entfallen.some((e) => e.startsWith('checks.'))) continue;
      if (erwartet.behaelter.checks === undefined) bereiche.push(angabe);
      else bereiche.push(...(regelZeilen(zeilen, angabe, roh.checks, klein) || [null]));
    }
  }
  return bereiche.includes(null) ? null : bereiche;
}

/**
 * Löscht ein Feld aus der Definition einer Tabellen-Datei.
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {string} feld Der Name des Feldes (ohne Rücksicht auf die Schreibung).
 * @returns {{ok: true, text: string, definition: object, entfallen: Array<string>}
 *   |{ok: false, code: string}}
 */
function loescheFeldImText(text, feld) {
  const quelle = String(text);
  const fm = extractFrontmatter(quelle);
  const roh = fm.data && fm.data[DB_TABLE_KEY];
  if (!istObjekt(roh) || !Array.isArray(roh.fields))
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const klein = String(feld).trim().toLowerCase();
  const j = roh.fields.findIndex(
    (e) => istObjekt(e) && alsText(e.name) !== null && e.name.trim().toLowerCase() === klein,
  );
  if (j < 0) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const erwartet = erwarteterBehaelter(roh, klein);
  const zeilen = quelle.split('\n');
  const bereiche = zuEntfernen(zeilen, roh, j, erwartet, klein);
  if (bereiche === null) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const neu = zeilen.slice();
  for (const b of [...bereiche].sort((x, y) => y.von - x.von)) neu.splice(b.von, b.bis - b.von);
  const ergebnis = neu.join('\n');

  // Die Gegenprobe: genau der erwartete Behälter, alle übrigen Angaben und der
  // Körper unverändert.
  const gelesen = extractFrontmatter(ergebnis);
  if (gelesen.parseError || !gelesen.data) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const { [DB_TABLE_KEY]: neuerBehaelter, ...rest } = gelesen.data;
  const { [DB_TABLE_KEY]: _alt, ...restVorher } = fm.data;
  if (
    stabil(neuerBehaelter) !== stabil(erwartet.behaelter) ||
    stabil(rest) !== stabil(restVorher) ||
    gelesen.body !== fm.body
  )
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  return {
    ok: true,
    text: ergebnis,
    definition: parseTableDefinition(gelesen.data),
    entfallen: erwartet.entfallen,
  };
}

// --- Werte, Zellen und Karteikarten -------------------------------------------------------

// Die gefüllten Werte des Feldes an Stelle `i` in den Datensätzen einer Datei der
// Tabellen-Form, in der Reihenfolge der Datei.
function werteDerDatei(text, fields, i, feld) {
  const rumpf = datensatzRumpf(text);
  if (!rumpf) return [];
  const zeilen = rumpf.rumpf.split('\n').map(ohneWagen).join('\n');
  const werte = [];
  for (const r of parseRecordBlock(zeilen, fields).records) {
    const wert = zellTexte(r)[i];
    if (r.id && typeof wert === 'string' && wert.trim() !== '')
      werte.push({ kennung: r.id, feld, wert });
  }
  return werte;
}

/**
 * Plant das Löschen eines Feldes über den Bestand einer Tabelle.
 *
 * @param {{bestand: object, schritt: object}} p
 * @returns {object} Der Plan in der Gestalt von `planeSchemaAenderung`, dazu
 *   `entfernteWerte` (je Datensatz Kennung, Feld und Zell-Text) und `loeschen`
 *   mit Feld, Zahl der gefüllten Werte, Wegfall von Schlüssel und Anzeige-Form
 *   und den entfallenden Angaben der eigenen Definition.
 */
function planeLoeschen({ bestand, schritt }) {
  const g = pruefeLoeschen(bestand.fields, schritt);
  if (!g.ok) return g;
  const altFields = bestand.fields;
  const kopf = bestand.dateien[0];
  const def = loescheFeldImText(kopf.text, g.feld);
  if (!def.ok) return def;
  const neuFields = def.definition.fields;
  const erwartet = altFields.filter((_f, n) => n !== g.index).map((f) => f.name);
  if (neuFields.length !== erwartet.length || neuFields.some((f, n) => f.name !== erwartet[n]))
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const kartei = istKarteiForm(bestand.definition);
  const neu = altFields.map((_f, n) => n).filter((n) => n !== g.index);
  const dateien = [];
  const entfernteWerte = [];
  let datensaetze = 0;
  let geschrieben = 0;
  // 4T-002668: Heißt das Feld genau wie die Kennung (`db-record`), ist die
  // gleichnamige Zeile einer Karteikarte deren Kennung und kein Wert des Felds.
  // Gelöscht wird dann allein der Eintrag der Definition; die Karteikarten bleiben
  // unberührt und behalten ihre Kennung, und es entfällt kein Wert.
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 116): Ein Feld
  // in anderer Schreibung (`DB-Record`) hat eigene Zeilen neben der Kennung; sie
  // entfallen und zählen mit, die Zeile der Kennung bleibt.
  const kennungsFeld = g.feld === DB_RECORD_KEY;
  for (const datei of bestand.dateien) {
    let text = datei.kopf ? def.text : datei.text;
    if (datei.karteikarte === true) {
      datensaetze += 1;
      if (kennungsFeld) continue;
      const [kennung] = [...datei.records.keys()];
      // Ohne die Kennung gelesen: `karteikartenWerte` achtet nicht auf die Schreibung
      // und hielte sie sonst für den Wert eines Felds `DB-Record`.
      const { [DB_RECORD_KEY]: _kennung, ...angaben } = extractFrontmatter(datei.text).data || {};
      const werte = karteikartenWerte(angaben, bestand.definition);
      const wert = werte[g.index] ? werte[g.index].text : '';
      if (kennung && wert.trim() !== '') entfernteWerte.push({ kennung, feld: g.feld, wert });
      const weg = entferneDateikopfAngabe(datei.text, g.feld);
      if (!weg.ok) return abgewiesen(PLAN_CODES.schreiben, { grund: weg.code, datei: datei.pfad });
      if (!weg.geaendert) continue;
      text = weg.text;
      geschrieben += 1;
    } else if (!kartei) {
      // 4T-002854: angefügt ohne Spreizen; je Datensatz der Datei ein Wert.
      for (const wert of werteDerDatei(text, altFields, g.index, g.feld)) entfernteWerte.push(wert);
      const zellen = planeDatei(text, altFields, neuFields, neu, '', true);
      if (!zellen.ok) return { ...zellen, datei: datei.pfad };
      text = zellen.text;
      datensaetze += zellen.datensaetze;
      geschrieben += zellen.datensaetze;
    }
    if (!datei.kopf && datei.karteikarte !== true) {
      const hilfe = segmentLeseHilfe(text, neuFields);
      if (!hilfe.ok) return { ...hilfe, datei: datei.pfad };
      text = hilfe.text;
    }
    if (text !== datei.text) {
      const rolle = datei.kopf ? 'kopf' : datei.karteikarte === true ? 'karte' : 'segment';
      dateien.push({ pfad: datei.pfad, gelesen: datei.text, neu: text, rolle });
    }
  }
  const angaben = { feld: g.feld, entfallen: def.entfallen };
  return {
    ok: true,
    dateien,
    definition: def.definition,
    eintraege: definitionsEintraege(kopf.text, def.text),
    datensaetze,
    geschriebeneDatensaetze: geschrieben,
    vorgaben: 0,
    vorgabeAngebot: false,
    kartei,
    beschreibung: { art: SCHEMA_ARTEN.loeschen, angaben },
    entfernteWerte,
    loeschen: {
      ...angaben,
      werte: entfernteWerte.length,
      schluessel: def.entfallen.includes('key'),
      anzeige: def.entfallen.includes('display'),
    },
  };
}

module.exports = {
  LOESCHEN_CODES,
  pruefeLoeschen,
  loescheFeldImText,
  planeLoeschen,
};
