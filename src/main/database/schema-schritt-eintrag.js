// 4T-002540 (Epic 3E-000267, F10 A, S12): Der Eintrag eines Schema-Schritts in
// die Tabellen-Datei — die Wirkung der Naht `trageSchrittEin` des Schema-Auftrags.
//
// **Quelle ist die Schritt-Beschreibung der Art** (`schrittBeschreibung` und die
// Planungen der Arten), ergänzt allein um die neue Reihenfolge beim Verschieben;
// sie wird aus dem neuen Text gelesen, den die Naht ohnehin bekommt, damit die
// Beschreibungen der Arten unverändert bleiben. Gestalt der Einträge in
// `src/shared/database/schema-schritte.js`.
//
// **Zeilenweise und mit Gegenprobe**, wie jede Änderung der Definition durch den
// Schema-Auftrag (`schema-auftrag-plan.js`): Eingefügt werden allein die Zeilen
// des neuen Eintrags am Ende der Liste `schemaSteps`; fehlt die Liste, entsteht
// sie als letzte Angabe des Behälters. Danach muss der Parser genau die bisherige
// Liste und den neuen Schritt lesen, und alles Übrige muss unverändert sein. Trifft
// der zeilenweise Weg die Liste nicht sicher (Fluss-Schreibweise), oder ist die
// vorhandene Liste fehlerhaft, wird nicht geraten, sondern abgewiesen: Eine Nummer
// hinter einer unbrauchbaren Folge wäre keine Aussage.
//
// Reine Funktion ohne Dateizugriff; geschrieben wird im Ablauf unter der Marke
// des Absichts-Protokolls, zusammen mit den übrigen Dateien des Auftrags.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter.js');
const {
  parseTableDefinition,
  DB_DEFAULT_COLUMN_TYPE,
} = require('../../shared/database/table-definition.js');
const { DB_SCHEMA_STEPS_KEY, schemaStandVon } = require('../../shared/database/schema-schritte.js');
const { yamlText, behaelterBereich, angabenIn } = require('./schema-umbenennen-plan.js');
const { stabil } = require('./definitions-schutz.js');

const SCHRITT_CODES = Object.freeze({
  nichtZeilenweise: 'schemaDefinitionNichtZeilenweise',
  fehlerhaft: 'schemaSchritteFehlerhaft',
  art: 'schemaSchrittUngueltig',
});

function abgewiesen(code) {
  return { ok: false, code };
}

function ohneWagen(zeile) {
  return zeile.endsWith('\r') ? zeile.slice(0, -1) : zeile;
}

function tiefe(zeile) {
  return ohneWagen(zeile).match(/^[ \t]*/)[0].length;
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

/**
 * Der Eintrag eines Schritts aus der Beschreibung der Art, ohne Nummer.
 *
 * @param {{art: string, angaben: object}} beschreibung Die Schritt-Beschreibung.
 * @param {Array<string>} reihenfolge Die Feld-Namen der neuen Definition.
 * @returns {object|null} null bei einer unbekannten Art.
 */
function schrittEintrag(beschreibung, reihenfolge) {
  const a = (beschreibung && beschreibung.angaben) || {};
  const op = beschreibung && beschreibung.art;
  switch (op) {
    case 'addField': {
      // 4T-002539: Ein Eintrag aus dem Text ohne `type` hat den Vorgabe-Typ; der
      // Schritt nennt ihn ausdrücklich, weil seine Gestalt den Typ verlangt.
      const feld = istObjekt(a.feld) ? a.feld : {};
      const field =
        typeof feld.type === 'string' && feld.type !== ''
          ? { ...feld }
          : { name: feld.name, type: DB_DEFAULT_COLUMN_TYPE, ...feld };
      const eintrag = { op, field, after: typeof a.nach === 'string' ? a.nach : null };
      // 4T-002541 (M5): nur wenn der Vorgabewert tatsächlich übernommen wurde.
      if (a.vorgabeUebernommen === true) eintrag.fillDefault = true;
      return eintrag;
    }
    case 'moveField':
      return { op, order: [...reihenfolge] };
    case 'renameField':
      return { op, from: a.feld, to: a.neu };
    case 'changeType': {
      const eintrag = { op, field: a.feld, from: a.alt, to: a.neu };
      if (Array.isArray(a.entfallen) && a.entfallen.length > 0) eintrag.dropped = [...a.entfallen];
      if (typeof a.ziel === 'string' && a.ziel !== '') eintrag.target = a.ziel;
      return eintrag;
    }
    case 'deleteField':
    case 'setRequired':
      return { op, field: a.feld };
    default:
      return null;
  }
}

function skalar(wert) {
  if (wert === null || wert === undefined) return 'null';
  if (typeof wert === 'number' || typeof wert === 'boolean') return String(wert);
  return yamlText(wert);
}

// Die Zeilen der Angaben eines Objekts in Block-Schreibweise, in beliebiger
// Tiefe; die erste Angabe beginnt mit `erste` (etwa Einrückung und Strich), die
// übrigen mit `innen`. 4T-002539: Ein Feld-Eintrag aus dem Text trägt Listen
// (`values`) und Objekte (`options`); beide stehen vollständig als Block, eine
// leere Liste und ein leeres Objekt in Fluss-Form. Eine Liste in einer Liste
// schreibt der Weg nicht; die Gegenprobe weist sie dann ab.
function objektZeilen(objekt, erste, innen) {
  const zeilen = [];
  for (const [schluessel, wert] of Object.entries(objekt)) {
    const vor = zeilen.length === 0 ? erste : innen;
    const kind = innen + '  ';
    if (Array.isArray(wert) && wert.length > 0) {
      zeilen.push(`${vor}${schluessel}:`);
      for (const w of wert) {
        if (istObjekt(w) && Object.keys(w).length > 0)
          zeilen.push(...objektZeilen(w, `${kind}- `, `${kind}  `));
        else zeilen.push(`${kind}- ${Array.isArray(w) ? '[]' : skalar(w)}`);
      }
    } else if (istObjekt(wert) && Object.keys(wert).length > 0) {
      zeilen.push(`${vor}${schluessel}:`, ...objektZeilen(wert, kind, kind));
    } else if (Array.isArray(wert)) zeilen.push(`${vor}${schluessel}: []`);
    else if (istObjekt(wert)) zeilen.push(`${vor}${schluessel}: {}`);
    else zeilen.push(`${vor}${schluessel}: ${skalar(wert)}`);
  }
  return zeilen;
}

// Die Zeilen eines Eintrags in Block-Schreibweise; `strich` ist die Einrückung
// des Strichs, die Angaben stehen zwei Stellen tiefer.
function eintragsZeilen(eintrag, strich) {
  return objektZeilen(eintrag, `${strich}- `, strich + '  ');
}

// Die Stelle, an der die Zeilen des neuen Eintrags eingefügt werden, und die
// Einrückung des Strichs; null, wenn der zeilenweise Weg die Liste nicht trifft.
function einfuegeStelle(zeilen) {
  const bereich = behaelterBereich(zeilen);
  if (!bereich) return null;
  const angaben = angabenIn(zeilen, bereich.von, bereich.bis);
  if (angaben.length === 0) return null;
  const t = tiefe(zeilen[angaben[0].von]);
  const liste = angaben.find((a) => a.name === DB_SCHEMA_STEPS_KEY);
  if (!liste) {
    const ende = Math.max(...angaben.map((a) => a.bis));
    return {
      vor: ende,
      kopf: `${' '.repeat(t)}${DB_SCHEMA_STEPS_KEY}:`,
      strich: ' '.repeat(t + 2),
    };
  }
  // Eine Liste mit Wert in derselben Zeile (Fluss-Schreibweise) trifft der Weg nicht.
  if (ohneWagen(zeilen[liste.von]).slice(liste.wertAb).replace(/#.*$/, '').trim() !== '')
    return null;
  const erster = zeilen.slice(liste.von + 1, liste.bis).find((z) => /^\s*-(\s|$)/.test(z));
  const strich = erster === undefined ? ' '.repeat(t + 2) : ' '.repeat(tiefe(erster));
  return { vor: liste.bis, kopf: null, strich };
}

/**
 * Trägt den Schema-Schritt einer Ausführung in den neuen Text der Tabellen-Datei ein.
 *
 * @param {string} text Der neue Text der Tabellen-Datei, nach der Änderung der Definition.
 * @param {{art: string, angaben: object}} beschreibung Die Schritt-Beschreibung der Art.
 * @returns {{ok: true, text: string, schritt: number}|{ok: false, code: string}}
 *   `schritt` ist die Nummer des eingetragenen Schritts, zugleich der neue Schema-Stand.
 */
function trageSchemaSchrittEin(text, beschreibung) {
  return trageEintragEin(text, (definition) =>
    schrittEintrag(
      beschreibung,
      definition.fields.map((f) => f.name),
    ),
  );
}

/**
 * 4T-002541 (M3, M4): Trägt einen fertigen Schritt-Eintrag (ohne Nummer) ein, mit
 * denselben Regeln und derselben Gegenprobe wie `trageSchemaSchrittEin`. Der
 * Migrations-Weg schreibt so den Eintrag, den die Quelle trägt.
 *
 * @param {string} text Der neue Text der Tabellen-Datei.
 * @param {object|((definition: object) => object|null)} eintrag Der Eintrag oder
 *   sein Erzeuger aus der gelesenen Definition.
 * @returns {{ok: true, text: string, schritt: number}|{ok: false, code: string}}
 */
function trageEintragEin(text, eintrag) {
  const quelle = String(text);
  const fm = extractFrontmatter(quelle);
  const roh = fm.data && fm.data[DB_TABLE_KEY];
  if (fm.parseError || !istObjekt(roh)) return abgewiesen(SCHRITT_CODES.nichtZeilenweise);
  const definition = parseTableDefinition(fm.data);
  const stand = schemaStandVon(definition);
  if (stand === null) return abgewiesen(SCHRITT_CODES.fehlerhaft);
  const gebaut = typeof eintrag === 'function' ? eintrag(definition) : eintrag;
  if (!istObjekt(gebaut)) return abgewiesen(SCHRITT_CODES.art);
  const schritt = { n: stand + 1, ...gebaut };

  const zeilen = quelle.split('\n');
  const stelle = einfuegeStelle(zeilen);
  if (stelle === null) return abgewiesen(SCHRITT_CODES.nichtZeilenweise);
  const wagen = quelle.includes('\r\n') ? '\r' : '';
  const neu = [
    ...(stelle.kopf === null ? [] : [stelle.kopf]),
    ...eintragsZeilen(schritt, stelle.strich),
  ];
  const ergebnis = [
    ...zeilen.slice(0, stelle.vor),
    ...neu.map((z) => z + wagen),
    ...zeilen.slice(stelle.vor),
  ].join('\n');

  // Die Gegenprobe: genau die bisherige Liste und der neue Schritt, sonst nichts.
  const gelesen = extractFrontmatter(ergebnis);
  if (gelesen.parseError || !gelesen.data) return abgewiesen(SCHRITT_CODES.nichtZeilenweise);
  const bisher = Array.isArray(roh[DB_SCHEMA_STEPS_KEY]) ? roh[DB_SCHEMA_STEPS_KEY] : [];
  const erwartet = {
    ...fm.data,
    [DB_TABLE_KEY]: { ...roh, [DB_SCHEMA_STEPS_KEY]: [...bisher, schritt] },
  };
  const nachher = parseTableDefinition(gelesen.data);
  if (
    stabil(gelesen.data) !== stabil(erwartet) ||
    gelesen.body !== fm.body ||
    schemaStandVon(nachher) !== schritt.n
  )
    return abgewiesen(SCHRITT_CODES.nichtZeilenweise);
  return { ok: true, text: ergebnis, schritt: schritt.n };
}

/**
 * 4T-002539 (E-E, O9, O17): Trägt mehrere Schritte nacheinander ein, in der
 * Reihenfolge der Beschreibungen (der festen Reihenfolge der Erkennung im
 * Text-Weg). Ganz oder gar nicht: Lässt sich ein Schritt nicht eintragen, bleibt
 * der Text ohne jeden Schritt.
 *
 * @param {string} text Der neue Text der Tabellen-Datei.
 * @param {Array<{art: string, angaben: object}>} beschreibungen
 * @returns {{ok: true, text: string, schritte: number[]}|{ok: false, code: string}}
 */
function trageSchemaSchritteEin(text, beschreibungen) {
  let stand = String(text);
  const schritte = [];
  for (const beschreibung of Array.isArray(beschreibungen) ? beschreibungen : []) {
    const eingetragen = trageSchemaSchrittEin(stand, beschreibung);
    if (!eingetragen.ok) return eingetragen;
    stand = eingetragen.text;
    schritte.push(eingetragen.schritt);
  }
  return { ok: true, text: stand, schritte };
}

module.exports = {
  SCHRITT_CODES,
  schrittEintrag,
  trageSchemaSchrittEin,
  trageSchemaSchritteEin,
  trageEintragEin,
  objektZeilen,
};
