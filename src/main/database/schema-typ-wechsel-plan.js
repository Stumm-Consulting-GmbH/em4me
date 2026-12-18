// 4T-002536 (Epic 3E-000267, F7 A, S8, S10): Die Text-Arbeit des Typ-Wechsels
// eines Feldes, als reine Funktionen ohne Dateizugriff.
//
// **Umdeuten, nie umwandeln** (F7 A). Geschrieben wird allein die Definition der
// Tabellen-Datei: die Angabe `type` des Feldes, beim Wechsel zu einem
// Datensatz-Verweis die Ziel-Tabelle unter `options.table`, und das Entfallen der
// Folge-Angaben. Datensatz-Zeilen, Folge-Segmente und Karteikarten bleiben
// zeichengleich, weil jeder Typ Text speichert und der Wert erst beim Lesen aus
// Text und Typ entsteht (`record-values.js`). Die Lese-Hilfe `db-fields` der
// Folge-Segmente nennt allein die Namen und bleibt damit ebenfalls stehen.
//
// **Folge-Angaben (S8): dieselbe Regel des Parsers, keine zweite Liste.** Eine
// Angabe am Feld entfällt, wenn der Parser der Definition
// (`parseTableDefinition`) sie für den alten Typ übernimmt und für den neuen
// verwirft, etwa `values` an einem Wahrheitswert, ein `default`, der nicht zum
// neuen Typ passt, oder ein Options-Schlüssel, den der neue Typ nicht kennt.
// Welche Angaben das sein können, steht nirgends hier: Verglichen werden die
// beiden Lesungen des Parsers. Eine Angabe, die der Parser schon für den alten
// Typ verworfen hat, bleibt unberührt; sie ist keine Folge des Wechsels.
//
// **Zeilenweise mit Gegenprobe** wie beim Umbenennen (`schema-umbenennen-plan.js`):
// Zuerst entsteht der erwartete Behälter `db-table` als Wert, danach der Text,
// in dem allein die Zeilen des einen Feld-Eintrags geändert werden. Der Parser
// des Dateikopfs muss aus dem neuen Text genau diesen Behälter, alle übrigen
// Angaben und den Körper unverändert lesen; sonst wird nicht geraten, sondern
// abgewiesen. Kommentare und Einrückung der übrigen Zeilen bleiben stehen.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  parseTableDefinition,
  istKarteiForm,
  DB_COLUMN_TYPES,
  DB_DEFAULT_COLUMN_TYPE,
} = require('../../shared/database/table-definition.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter.js');
const { definitionsEintraege } = require('./definitions-beleg.js');
const { stabil } = require('./definitions-schutz.js');
const { yamlText } = require('./schema-umbenennen-plan.js');
const { SCHEMA_ARTEN, PLAN_CODES, feldListe } = require('./schema-auftrag-plan.js');

// Der Datensatz-Verweis und seine Ziel-Angabe (`table-columns.js`).
const VERWEIS_TYP = 'record';
const OPTIONEN = 'options';
const ZIEL_ANGABE = 'table';

// Sprachneutrale Codes; ohne «sperr» und «lock», weil der Sprach-Schlüssel den
// Code trägt (Wächter in `db-sperr-ordnername.test.js`).
const TYP_WECHSEL_CODES = Object.freeze({
  typUnveraendert: 'schemaTypUnveraendert',
  zielFehlt: 'schemaZielTabelleFehlt',
});

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function istText(wert) {
  return typeof wert === 'string' && wert.trim() !== '';
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function klein(wert) {
  return String(wert).trim().toLowerCase();
}

function ohneWagen(zeile) {
  return zeile.endsWith('\r') ? zeile.slice(0, -1) : zeile;
}

function tiefe(zeile) {
  return ohneWagen(zeile).match(/^[ \t]*/)[0].length;
}

/**
 * Prüft einen Typ-Wechsel gegen die Felder der Definition.
 *
 * @param {Array<{name: string, type: string}>} fields Die gelesenen Felder.
 * @param {{name: string, typ: string, zielTabelle?: string}} schritt
 * @returns {{ok: true, feld: string, alt: string, neu: string, ziel: string|null}
 *   |{ok: false, code: string}}
 */
function pruefeTypWechsel(fields, schritt) {
  const s = istObjekt(schritt) ? schritt : {};
  const i = istText(s.name) ? fields.findIndex((f) => f.name.toLowerCase() === klein(s.name)) : -1;
  if (i < 0) return abgewiesen(PLAN_CODES.feldUnbekannt, { feld: s.name || null });
  if (!DB_COLUMN_TYPES.includes(s.typ))
    return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise: ['type'] });
  const alt = fields[i].type || DB_DEFAULT_COLUMN_TYPE;
  if (s.typ === alt) return abgewiesen(TYP_WECHSEL_CODES.typUnveraendert, { feld: fields[i].name });
  if (s.typ === VERWEIS_TYP && !istText(s.zielTabelle))
    return abgewiesen(TYP_WECHSEL_CODES.zielFehlt, { feld: fields[i].name });
  const ziel = s.typ === VERWEIS_TYP ? s.zielTabelle.trim() : null;
  return { ok: true, feld: fields[i].name, alt, neu: s.typ, ziel };
}

// --- Der erwartete Eintrag ---------------------------------------------------------------

// Das gelesene Feld, wenn an Stelle `j` der rohen Liste `eintrag` steht.
function gelesenesFeld(roh, j, eintrag) {
  const behaelter = { ...roh, fields: roh.fields.map((e, n) => (n === j ? eintrag : e)) };
  const definition = parseTableDefinition({ [DB_TABLE_KEY]: behaelter });
  const name = klein(eintrag.name);
  return definition.fields.find((f) => f.name.toLowerCase() === name) || null;
}

// Der rohe Eintrag nach dem Wechsel und die Angaben, die dabei entfallen. Eine
// Angabe entfällt, wenn der Parser sie vorher las und nachher nicht mehr.
function erwarteterEintrag(roh, j, g) {
  const alt = roh.fields[j];
  const kandidat = { ...alt, type: g.neu };
  if (g.ziel !== null)
    kandidat[OPTIONEN] = {
      ...(istObjekt(alt[OPTIONEN]) ? alt[OPTIONEN] : {}),
      [ZIEL_ANGABE]: g.ziel,
    };
  const vorher = gelesenesFeld(roh, j, alt);
  const nachher = gelesenesFeld(roh, j, kandidat);
  if (!vorher || !nachher) return null;
  const entfallen = [];
  for (const angabe of Object.keys(kandidat)) {
    if (angabe === 'name' || angabe === 'type' || angabe === OPTIONEN) continue;
    if (vorher[angabe] !== undefined && nachher[angabe] === undefined) {
      entfallen.push(angabe);
      delete kandidat[angabe];
    }
  }
  if (istObjekt(kandidat[OPTIONEN])) {
    const optionen = { ...kandidat[OPTIONEN] };
    const vo = vorher.options || {};
    const no = nachher.options || {};
    for (const schluessel of Object.keys(optionen)) {
      if (g.ziel !== null && schluessel === ZIEL_ANGABE) continue;
      if (vo[schluessel] !== undefined && no[schluessel] === undefined) {
        entfallen.push(`${OPTIONEN}.${schluessel}`);
        delete optionen[schluessel];
      }
    }
    const hatte = Object.keys(kandidat[OPTIONEN]).length > 0;
    if (hatte && Object.keys(optionen).length === 0) delete kandidat[OPTIONEN];
    else kandidat[OPTIONEN] = optionen;
  }
  return { kandidat, entfallen };
}

// --- Die Zeilen des Eintrags -------------------------------------------------------------

// Die Angaben eines Feld-Eintrags mit ihren Zeilen (`bis` ausschließlich). Die
// erste steht auf der Strich-Zeile; jede weitere auf der Tiefe hinter dem Strich.
// Tiefer eingerückte Zeilen, Leer- und Kommentar-Zeilen und Striche einer Liste
// auf gleicher Tiefe gehören zur vorigen Angabe. null für eine Form, die der
// zeilenweise Weg nicht sicher trifft (Eintrag in einer Zeile).
function eintragsAngaben(zeilen, eintrag) {
  const kopf = /^(\s*-\s+)/.exec(ohneWagen(zeilen[eintrag.von]));
  if (!kopf) return null;
  const t = kopf[1].length;
  const angaben = [];
  for (let i = eintrag.von; i < eintrag.bis; i++) {
    const z = ohneWagen(zeilen[i]);
    if (i > eintrag.von) {
      if (z.trim() === '' || z.trim().startsWith('#') || tiefe(z) !== t) continue;
      if (/^\s*-(\s|$)/.test(z)) continue;
    }
    const m = /^([A-Za-z_][\w-]*)\s*:(\s|$)/.exec(z.slice(t));
    if (!m) return null;
    if (angaben.length > 0) angaben[angaben.length - 1].bis = i;
    angaben.push({ name: m[1], von: i, bis: eintrag.bis, kopf: i === eintrag.von });
  }
  return { tiefe: t, angaben };
}

function yamlWert(wert) {
  if (typeof wert === 'number' || typeof wert === 'boolean') return String(wert);
  if (typeof wert === 'string') return yamlText(wert);
  return JSON.stringify(wert);
}

const TYP_ZEILE = /^(\s*(?:-\s+)?type\s*:\s*)(["']?)([A-Za-z]+)\2(\s*(?:#.*)?)$/;
const OPTION_ZEILE = /^(\s*)([A-Za-z_][\w-]*)\s*:(\s|$)/;

// Die neuen Zeilen der Angabe `options`: Zeile für Zeile, wenn sie ein Block aus
// einzeiligen Schlüsseln ist (Kommentare und übrige Schlüssel bleiben), sonst als
// Block neu geschrieben. Ohne verbleibende Schlüssel entfällt die Angabe.
function optionsZeilen(zeilen, angabe, erwartet, t, wagen) {
  if (!istObjekt(erwartet) || Object.keys(erwartet).length === 0) return [];
  const kopfZeile = ohneWagen(zeilen[angabe.von]);
  const kinder = [];
  for (let i = angabe.von + 1; i < angabe.bis; i++) kinder.push(ohneWagen(zeilen[i]));
  const inhalt = kinder.filter((z) => z.trim() !== '' && !z.trim().startsWith('#'));
  const tiefeKind = inhalt.length > 0 ? tiefe(inhalt[0]) : t + 2;
  const zeilenweise =
    /:\s*(#.*)?$/.test(kopfZeile) &&
    inhalt.every((z) => tiefe(z) === tiefeKind && OPTION_ZEILE.test(z));
  const kind = (k, w) => `${' '.repeat(tiefeKind)}${k}: ${yamlWert(w)}`;
  if (!zeilenweise)
    return [
      `${' '.repeat(t)}${OPTIONEN}:`,
      ...Object.entries(erwartet).map(([k, w]) => kind(k, w)),
    ].map((z) => z + wagen);
  const neu = [kopfZeile];
  const gesehen = new Set();
  for (const z of kinder) {
    const m = OPTION_ZEILE.exec(z);
    if (!m || z.trim().startsWith('#')) {
      neu.push(z);
      continue;
    }
    gesehen.add(m[2]);
    if (!(m[2] in erwartet)) continue;
    neu.push(stabil(erwartet[m[2]]) === stabil(angabe.roh[m[2]]) ? z : kind(m[2], erwartet[m[2]]));
  }
  for (const [k, w] of Object.entries(erwartet)) if (!gesehen.has(k)) neu.push(kind(k, w));
  return neu.map((z) => z + wagen);
}

// Ändert die Zeilen des Eintrags; liefert den neuen Text oder null.
function aendereEintrag(zeilen, eintrag, rohEintrag, erwartet, wagen) {
  const gelesen = eintragsAngaben(zeilen, eintrag);
  if (gelesen === null) return null;
  const { tiefe: t, angaben } = gelesen;
  const finde = (name) => angaben.find((a) => a.name === name);
  const schritte = [];
  const typ = finde('type');
  if (typ) {
    const m = TYP_ZEILE.exec(ohneWagen(zeilen[typ.von]));
    if (!m || typ.bis - typ.von > 1) return null;
    schritte.push({ von: typ.von, bis: typ.von + 1, neu: [m[1] + erwartet.type + m[4] + wagen] });
  } else {
    const nach = angaben[0].bis;
    schritte.push({
      von: nach,
      bis: nach,
      neu: [`${' '.repeat(t)}type: ${erwartet.type}${wagen}`],
    });
  }
  for (const angabe of angaben) {
    if (angabe.name === 'type' || angabe.name === OPTIONEN || angabe.name in erwartet) continue;
    if (!(angabe.name in rohEintrag)) continue;
    if (angabe.kopf) return null;
    schritte.push({ von: angabe.von, bis: angabe.bis, neu: [] });
  }
  if (stabil(erwartet[OPTIONEN]) !== stabil(rohEintrag[OPTIONEN])) {
    const optionen = finde(OPTIONEN);
    if (optionen && optionen.kopf) return null;
    if (optionen) {
      const mitRoh = {
        ...optionen,
        roh: istObjekt(rohEintrag[OPTIONEN]) ? rohEintrag[OPTIONEN] : {},
      };
      schritte.push({
        von: optionen.von,
        bis: optionen.bis,
        neu: optionsZeilen(zeilen, mitRoh, erwartet[OPTIONEN], t, wagen),
      });
    } else {
      const leer = { von: eintrag.bis, bis: eintrag.bis, roh: {} };
      schritte.push({
        von: eintrag.bis,
        bis: eintrag.bis,
        neu: optionsZeilen(zeilen, leer, erwartet[OPTIONEN], t, wagen),
      });
    }
  }
  // Von hinten nach vorn; bei gleicher Stelle der später angelegte Schritt zuerst,
  // damit eine Typ-Zeile vor einem neuen Block `options` zu stehen kommt.
  const geordnet = schritte.map((s, n) => ({ ...s, n })).sort((a, b) => b.von - a.von || b.n - a.n);
  const neu = zeilen.slice();
  for (const s of geordnet) neu.splice(s.von, s.bis - s.von, ...s.neu);
  return neu;
}

/**
 * Wechselt den Typ eines Feldes in der Definition einer Tabellen-Datei.
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {{feld: string, neu: string, ziel: string|null}} g Ergebnis von `pruefeTypWechsel`.
 * @returns {{ok: true, text: string, definition: object, entfallen: Array<string>}
 *   |{ok: false, code: string}}
 */
function wechsleTypImText(text, g) {
  const quelle = String(text);
  const fm = extractFrontmatter(quelle);
  const roh = fm.data && fm.data[DB_TABLE_KEY];
  if (!istObjekt(roh) || !Array.isArray(roh.fields))
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const name = klein(g.feld);
  const j = roh.fields.findIndex((e) => istObjekt(e) && istText(e.name) && klein(e.name) === name);
  const zeilen = quelle.split('\n');
  const liste = feldListe(zeilen);
  const erwartet = j < 0 ? null : erwarteterEintrag(roh, j, g);
  if (erwartet === null || liste === null || !liste.eintraege[j])
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const wagen = quelle.includes('\r\n') ? '\r' : '';
  const neu = aendereEintrag(zeilen, liste.eintraege[j], roh.fields[j], erwartet.kandidat, wagen);
  if (neu === null) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const ergebnis = neu.join('\n');

  // Die Gegenprobe: genau der erwartete Behälter, alle übrigen Angaben und der
  // Körper unverändert, und der Parser liest das Feld im neuen Typ.
  const erwarteterBehaelter = {
    ...roh,
    fields: roh.fields.map((e, n) => (n === j ? erwartet.kandidat : e)),
  };
  const gelesen = extractFrontmatter(ergebnis);
  if (gelesen.parseError || !gelesen.data) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const { [DB_TABLE_KEY]: neuerBehaelter, ...rest } = gelesen.data;
  const { [DB_TABLE_KEY]: _alt, ...restVorher } = fm.data;
  const definition = parseTableDefinition(gelesen.data);
  const feld = definition.fields.find((f) => f.name.toLowerCase() === name);
  if (
    stabil(neuerBehaelter) !== stabil(erwarteterBehaelter) ||
    stabil(rest) !== stabil(restVorher) ||
    gelesen.body !== fm.body ||
    !feld ||
    feld.type !== g.neu
  )
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  return { ok: true, text: ergebnis, definition, entfallen: erwartet.entfallen };
}

/**
 * Plant den Typ-Wechsel eines Feldes über den Bestand einer Tabelle. Geschrieben
 * wird allein die Tabellen-Datei; die Zahl der ungültigen Werte ergänzt der
 * Ablauf aus der Prüfung gegen die geänderte Definition.
 *
 * @param {{bestand: object, schritt: object}} p
 * @returns {object} Der Plan in der Gestalt von `planeSchemaAenderung`, dazu
 *   `typWechsel` mit Feld, altem und neuem Typ, Ziel-Tabelle, entfallenen Angaben
 *   und den Aussagen, ob Verweis-Prüfung und Lösch-Schutz beginnen oder enden.
 */
function planeTypWechsel({ bestand, schritt }) {
  const g = pruefeTypWechsel(bestand.fields, schritt);
  if (!g.ok) return g;
  const kopf = bestand.dateien[0];
  const def = wechsleTypImText(kopf.text, g);
  if (!def.ok) return def;
  const kartei = istKarteiForm(bestand.definition);
  const datensaetze = kartei
    ? bestand.dateien.filter((d) => d.karteikarte === true).length
    : bestand.dateien.reduce((n, d) => n + d.records.size, 0);
  const angaben = { feld: g.feld, alt: g.alt, neu: g.neu, ziel: g.ziel, entfallen: def.entfallen };
  return {
    ok: true,
    dateien: [{ pfad: kopf.pfad, gelesen: kopf.text, neu: def.text, rolle: 'kopf' }],
    definition: def.definition,
    eintraege: definitionsEintraege(kopf.text, def.text),
    datensaetze,
    geschriebeneDatensaetze: 0,
    vorgaben: 0,
    vorgabeAngebot: false,
    kartei,
    beschreibung: { art: SCHEMA_ARTEN.typWechsel, angaben },
    typWechsel: {
      ...angaben,
      verweisBeginnt: g.neu === VERWEIS_TYP,
      verweisEndet: g.alt === VERWEIS_TYP,
    },
  };
}

module.exports = {
  TYP_WECHSEL_CODES,
  pruefeTypWechsel,
  wechsleTypImText,
  planeTypWechsel,
  // 4T-002537: die Angaben eines Feld-Eintrags für das Löschen.
  eintragsAngaben,
};
