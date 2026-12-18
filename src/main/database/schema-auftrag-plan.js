// 4T-002534 (Epic 3E-000267, S1, S4, S6, F3 B, F4 A): Die Planung eines
// Schema-Auftrags als reine Funktion — aus der alten Definition, dem
// Änderungs-Schritt und den gelesenen Texten der Tabelle die neuen Texte.
//
// **Kein Dateizugriff, keine Sperre, kein Beleg.** Was hier entsteht, sind
// Texte und Zahlen; gelesen, gesperrt und geschrieben wird im Ablauf
// (`schema-auftrag.js`) unter der Klammer des Absichts-Protokolls. Die Trennung
// macht jede Änderungs-Art ohne Temp-Verzeichnis prüfbar und hält den Ablauf
// frei von Text-Arbeit.
//
// **Die Definition wird zeilenweise geändert und nicht neu serialisiert.** Die
// Tabellen-Datei ist eine Datei des Anwenders: Kommentare, Reihenfolge der
// Angaben und Einrückung bleiben stehen, eingefügt oder vertauscht werden allein
// die Zeilen der Feld-Einträge in der Liste `fields` (Muster der Kopf-Zeilen
// einer Karteikarte, `karteikarte-schreiben.js`). Trägt die Datei die Liste in
// einer Form, die der zeilenweise Weg nicht sicher trifft (Fluss-Schreibweise,
// Behälter in einer Zeile), wird nicht geraten, sondern abgewiesen; danach wird
// das Ergebnis gegen den Parser der Definition gehalten.
//
// **Datensätze wechseln ihr Segment nie** (S4): Jede Datei behält ihre
// Datensätze, der Teiler wird nicht gerufen, und ein Segment darf durch eine
// neue Spalte über die Schwelle wachsen (E26.2). In jedem Folge-Segment wird die
// Lese-Hilfe `db-fields` nachgezogen (E26.3).
//
// **Zellen.** In der Tabellen-Form bekommt jeder Datensatz beim Hinzufügen an
// der Stelle des neuen Feldes eine Zelle (leer oder mit dem übernommenen
// Vorgabewert, S6, F3 B); beim Umsortieren wandern die Zellen mit (F4 A). Eine
// fehlende Zelle vor der Stelle wird dabei leer ergänzt, eine überzählige bleibt
// hinter den Feldern stehen (E3.7). In der Kartei-Form stehen die Werte unter
// dem Feld-Namen: Umsortieren ändert allein die Definition, Hinzufügen schreibt
// eine Karteikarte nur, wenn der Vorgabewert übernommen wird.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  parseTableDefinition,
  istKarteiForm,
  DB_COLUMN_TYPES,
} = require('../../shared/database/table-definition.js');
const {
  DB_TABLE_KEY,
  DB_SEGMENT_FIELDS_KEY,
  formatSegmentFelder,
} = require('../../shared/database/behaelter.js');
const {
  ART_AENDERN,
  schreibeDatensaetze,
  zellTexte,
} = require('../../shared/database/record-write.js');
const { datensatzRumpf } = require('../../shared/database/record-segment.js');
const { parseRecordBlock } = require('../../shared/database/record-block.js');
const { zellTextAusDateikopf } = require('../../shared/database/karteikarte.js');
const {
  ersetzeDateikopfAngaben,
  benenneDateikopfAngabeUm,
  wertSchreibweise,
  KARTEIKARTE_SCHREIBEN_CODES,
} = require('../../shared/database/karteikarte-schreiben.js');
const { definitionsEintraege } = require('./definitions-beleg.js');
const { stabil } = require('./definitions-schutz.js');
const { yamlText, benenneDefinitionUm } = require('./schema-umbenennen-plan.js');
// 4T-002539: die Block-Schreibweise in beliebiger Tiefe für einen rohen Feld-Eintrag.
const { objektZeilen } = require('./schema-schritt-eintrag.js');

// Die Änderungs-Arten; die folgenden Tasks des Epics fügen ihre an.
const SCHEMA_ARTEN = Object.freeze({
  hinzufuegen: 'addField',
  verschieben: 'moveField',
  // 4T-002535 (F6 A, S5): Feld umbenennen.
  umbenennen: 'renameField',
  // 4T-002536 (F7 A, S8): Typ eines Feldes wechseln; geplant in
  // `schema-typ-wechsel-plan.js`, das die Feld-Liste dieses Moduls mitbenutzt.
  typWechsel: 'changeType',
  // 4T-002537 (F8 B, S5): Feld löschen; geplant in `schema-loeschen-plan.js`.
  loeschen: 'deleteField',
  // 4T-002538 (F1 A, F9 A): Pflicht-Angabe setzen; geplant in `schema-pflicht-plan.js`.
  pflicht: 'setRequired',
});

const RICHTUNGEN = Object.freeze({ hoch: 'up', runter: 'down' });

// Sprachneutrale Codes der Planung; die Texte entstehen in der Oberfläche.
const PLAN_CODES = Object.freeze({
  schritt: 'schemaSchrittUngueltig',
  feldVorhanden: 'schemaFeldVorhanden',
  feldUngueltig: 'schemaFeldUngueltig',
  feldUnbekannt: 'schemaFeldUnbekannt',
  randErreicht: 'schemaVerschiebenAmRand',
  definitionNichtZeilenweise: 'schemaDefinitionNichtZeilenweise',
  datensatzOhneKennung: 'schemaDatensatzOhneKennung',
  schreiben: 'schemaZellenNichtSchreibbar',
  // 4T-002535: Eine Karteikarte trägt den neuen Namen schon als eigene Angabe.
  karteikarteFuehrtNamen: 'schemaKarteikarteFuehrtNamen',
});

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function istText(wert) {
  return typeof wert === 'string' && wert.trim() !== '';
}

// Nacharbeit aus dem Sicherheits-Review vom 2026-11-07: Ein Feld-Name trägt
// keine Steuerzeichen (unter U+0020 und U+007F), keine Zeilenenden (auch nicht
// U+0085, U+2028, U+2029) und nicht die Zeichenfolgen `{{` und `}}`. Sonst
// schöbe er beim Schreiben eine Angabe in den Dateikopf einer Karteikarte oder
// bräche einen Masken-Platzhalter auf. Doppelpunkt, `#`, Anführungszeichen und
// Leerzeichen bleiben erlaubt, weil Schlüssel und Werte geschützt geschrieben werden.
// eslint-disable-next-line no-control-regex
const NAME_VERBOTEN = /[\u0000-\u001f\u007f\u0085\u2028\u2029]|\{\{|\}\}/;
function nameZeichenGueltig(name) {
  return typeof name === 'string' && !NAME_VERBOTEN.test(name);
}

function ohneWagen(zeile) {
  return zeile.endsWith('\r') ? zeile.slice(0, -1) : zeile;
}

function einrueckung(zeile) {
  return ohneWagen(zeile).match(/^[ \t]*/)[0];
}

// --- Der Schritt ------------------------------------------------------------------------

// Ein Vorgabewert kommt als Text aus der Eingabe und wird nach dem Typ des
// Feldes gedeutet, wie YAML ihn im Dateikopf läse. Ein nicht deutbarer bleibt
// Text, und der Parser der Definition meldet ihn.
function vorgabeNachTyp(type, text) {
  if (typeof text !== 'string' || text === '') return undefined;
  if (type === 'number' && /^-?\d+(\.\d+)?$/.test(text.trim())) return Number(text.trim());
  if (type === 'boolean') {
    if (/^(true|x)$/i.test(text.trim())) return true;
    if (/^false$/i.test(text.trim())) return false;
  }
  return text;
}

// Der rohe Definitions-Eintrag des neuen Feldes, wie er im Dateikopf stehen wird.
function neuerEintrag(schritt) {
  const eintrag = { name: schritt.name.trim(), type: schritt.typ };
  if (istText(schritt.beschriftung)) eintrag.label = schritt.beschriftung.trim();
  const vorgabe = vorgabeNachTyp(schritt.typ, schritt.vorgabe);
  if (vorgabe !== undefined) eintrag.default = vorgabe;
  return eintrag;
}

function feldIndex(fields, name) {
  const klein = String(name).trim().toLowerCase();
  return fields.findIndex((feld) => feld.name.toLowerCase() === klein);
}

function istRoh(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

// 4T-002539 (E-D): Hinzufügen mit dem rohen Feld-Eintrag, wie er im Text steht.
// Geprüft wie der gebildete Eintrag über den Parser der Definition; geschrieben
// wird er vollständig in Block-Schreibweise (`objektZeilen`).
function pruefeRohEintrag(fields, s) {
  const eintrag = JSON.parse(JSON.stringify(s.eintrag));
  if (!istText(eintrag.name) || !nameZeichenGueltig(eintrag.name))
    return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise: ['name'] });
  if (feldIndex(fields, eintrag.name) >= 0)
    return abgewiesen(PLAN_CODES.feldVorhanden, { feld: eintrag.name.trim() });
  if (eintrag.type !== undefined && !DB_COLUMN_TYPES.includes(eintrag.type))
    return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise: ['type'] });
  if (!Number.isSafeInteger(s.stelle) || s.stelle < 0 || s.stelle > fields.length)
    return abgewiesen(PLAN_CODES.schritt, { grund: 'stelle' });
  const probe = parseTableDefinition({ [DB_TABLE_KEY]: { fields: [eintrag] } });
  const hinweise = probe.hints.filter((h) => h.index === 0).map((h) => h.key || h.code);
  if (hinweise.length > 0 || probe.fields.length !== 1)
    return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise });
  const alt = fields.map((_f, i) => i);
  const neu = [...alt.slice(0, s.stelle), -1, ...alt.slice(s.stelle)];
  return { ok: true, eintrag, feld: probe.fields[0], neu, roh: true };
}

// 4T-002539 (E-D): Umsortieren mit der vollen neuen Reihenfolge als eine Änderung.
function pruefeReihenfolge(fields, reihenfolge) {
  const neu = reihenfolge.map((name) => (istText(name) ? feldIndex(fields, name) : -1));
  if (
    neu.length !== fields.length ||
    neu.some((i) => i < 0) ||
    new Set(neu).size !== neu.length ||
    neu.every((v, i) => v === i)
  )
    return abgewiesen(PLAN_CODES.schritt, { grund: 'reihenfolge' });
  return { ok: true, neu, reihenfolge: true };
}

/**
 * Prüft einen Änderungs-Schritt gegen die Definition, ohne etwas zu bilden.
 *
 * - `addField`: `{art, name, typ, stelle, beschriftung?, vorgabe?}`; `stelle` ist
 *   der Index, an dem das Feld stehen wird (0 bis Zahl der Felder). Ein Name, den
 *   die Tabelle ohne Rücksicht auf die Schreibung schon führt, wird abgewiesen;
 *   ungültige Angaben mit den Hinweisen des Parsers der Definition.
 * - `moveField`: `{art, name, richtung}` mit `up` oder `down`.
 * - `renameField` (4T-002535): `{art, name, neuerName}`.
 *
 * @param {Array<{name: string}>} fields Die Felder der Definition.
 * @param {object} schritt Der Änderungs-Schritt.
 * @returns {{ok: true, eintrag?: object, neu: Array<number>}|{ok: false, code: string}}
 *   `neu` ordnet jeder Stelle der neuen Feld-Liste den Index des alten Feldes zu,
 *   `-1` für das neue.
 */
function pruefeSchritt(fields, schritt) {
  const s = schritt && typeof schritt === 'object' ? schritt : {};
  const alt = fields.map((_f, i) => i);
  // 4T-002539 (E-D): der rohe Feld-Eintrag aus dem Text und die volle Reihenfolge.
  if (s.art === SCHEMA_ARTEN.hinzufuegen && istRoh(s.eintrag)) return pruefeRohEintrag(fields, s);
  if (s.art === SCHEMA_ARTEN.verschieben && Array.isArray(s.reihenfolge))
    return pruefeReihenfolge(fields, s.reihenfolge);
  if (s.art === SCHEMA_ARTEN.hinzufuegen) {
    if (!istText(s.name) || !nameZeichenGueltig(s.name))
      return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise: ['name'] });
    if (feldIndex(fields, s.name) >= 0)
      return abgewiesen(PLAN_CODES.feldVorhanden, { feld: s.name.trim() });
    if (!DB_COLUMN_TYPES.includes(s.typ))
      return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise: ['type'] });
    if (!Number.isSafeInteger(s.stelle) || s.stelle < 0 || s.stelle > fields.length)
      return abgewiesen(PLAN_CODES.schritt, { grund: 'stelle' });
    const eintrag = neuerEintrag(s);
    // Dieselbe Auslegung wie beim Lesen der Tabelle: Was der Parser am Eintrag
    // bemängelt, wird nicht geschrieben.
    const probe = parseTableDefinition({ [DB_TABLE_KEY]: { fields: [eintrag] } });
    const hinweise = probe.hints.filter((h) => h.index === 0).map((h) => h.key || h.code);
    if (hinweise.length > 0 || probe.fields.length !== 1)
      return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise });
    const neu = [...alt.slice(0, s.stelle), -1, ...alt.slice(s.stelle)];
    return { ok: true, eintrag, feld: probe.fields[0], neu };
  }
  if (s.art === SCHEMA_ARTEN.verschieben) {
    const i = istText(s.name) ? feldIndex(fields, s.name) : -1;
    if (i < 0) return abgewiesen(PLAN_CODES.feldUnbekannt, { feld: s.name || null });
    const j =
      s.richtung === RICHTUNGEN.hoch ? i - 1 : s.richtung === RICHTUNGEN.runter ? i + 1 : null;
    if (j === null) return abgewiesen(PLAN_CODES.schritt, { grund: 'richtung' });
    if (j < 0 || j >= fields.length)
      return abgewiesen(PLAN_CODES.randErreicht, { feld: fields[i].name });
    const neu = alt.slice();
    neu[i] = j;
    neu[j] = i;
    return { ok: true, neu, von: i, nach: j };
  }
  if (s.art === SCHEMA_ARTEN.umbenennen) {
    // 4T-002535: Ein leerer Name und einer, den ein ANDERES Feld ohne Rücksicht auf
    // die Schreibung schon führt, werden abgewiesen. Das Feld selbst kollidiert
    // nicht mit sich: Ein Wechsel allein der Schreibweise ist erlaubt
    // (Entscheidung O14 vom 2026-11-05); ein zeichengleicher Name ändert nichts
    // und wird wie ein vorhandener abgewiesen.
    const i = istText(s.name) ? feldIndex(fields, s.name) : -1;
    if (i < 0) return abgewiesen(PLAN_CODES.feldUnbekannt, { feld: s.name || null });
    if (!istText(s.neuerName) || !nameZeichenGueltig(s.neuerName))
      return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise: ['name'] });
    const j = feldIndex(fields, s.neuerName);
    if ((j >= 0 && j !== i) || fields[i].name === s.neuerName.trim())
      return abgewiesen(PLAN_CODES.feldVorhanden, { feld: s.neuerName.trim() });
    const probe = parseTableDefinition({ [DB_TABLE_KEY]: { fields: [{ name: s.neuerName }] } });
    if (probe.fields.length !== 1)
      return abgewiesen(PLAN_CODES.feldUngueltig, { hinweise: ['name'] });
    return { ok: true, neu: alt, von: i, alt: fields[i].name, neuerName: s.neuerName.trim() };
  }
  return abgewiesen(PLAN_CODES.schritt, { grund: 'art' });
}

/**
 * Die Schritt-Beschreibung je Art für die Naht des Schema-Schritts (S12). Ihre
 * Gestalt im Behälter `db-table` legt `schema-schritt-eintrag.js` fest, das aus
 * ihr den Eintrag der Liste `schemaSteps` baut.
 *
 * @param {object} schritt Ein geprüfter Schritt.
 * @param {Array<{name: string}>} fields Die alten Felder.
 * @returns {{art: string, angaben: object}}
 */
function schrittBeschreibung(schritt, fields) {
  if (schritt.art === SCHEMA_ARTEN.verschieben && Array.isArray(schritt.reihenfolge))
    return {
      art: schritt.art,
      angaben: { reihenfolge: schritt.reihenfolge.map((n) => fields[feldIndex(fields, n)].name) },
    };
  if (schritt.art === SCHEMA_ARTEN.hinzufuegen) {
    const eintrag = istRoh(schritt.eintrag)
      ? JSON.parse(JSON.stringify(schritt.eintrag))
      : neuerEintrag(schritt);
    const davor = schritt.stelle > 0 ? fields[schritt.stelle - 1].name : null;
    return { art: schritt.art, angaben: { feld: eintrag, stelle: schritt.stelle, nach: davor } };
  }
  const i = feldIndex(fields, schritt.name);
  if (schritt.art === SCHEMA_ARTEN.umbenennen)
    return { art: schritt.art, angaben: { feld: fields[i].name, neu: schritt.neuerName.trim() } };
  return {
    art: schritt.art,
    angaben: { feld: fields[i].name, richtung: schritt.richtung, von: i },
  };
}

// --- Die Definition im Text -------------------------------------------------------------

// `yamlText` (Skalar ohne oder mit Anführungszeichen) teilt dieses Modul mit dem
// Umbenennen (`schema-umbenennen-plan.js`).
function yamlWert(wert) {
  if (typeof wert === 'number' || typeof wert === 'boolean') return String(wert);
  return JSON.stringify(String(wert));
}

// Die Zeilen des Frontmatters: Index der öffnenden und der schließenden Zeile.
const BOM = new RegExp('^' + String.fromCharCode(0xfeff));
function frontmatterGrenzen(zeilen) {
  if (zeilen.length === 0 || ohneWagen(zeilen[0]).replace(BOM, '') !== '---') return null;
  for (let i = 1; i < zeilen.length; i++) if (ohneWagen(zeilen[i]) === '---') return { bis: i };
  return null;
}

// Die Feld-Liste im Text: Einrückung des Strichs und die Zeilen-Bereiche der
// Einträge (`von` einschließlich, `bis` ausschließlich). null, wenn der
// zeilenweise Weg die Liste nicht sicher trifft.
function feldListe(zeilen) {
  const fm = frontmatterGrenzen(zeilen);
  if (!fm) return null;
  const behaelter = zeilen.findIndex(
    (z, i) => i < fm.bis && /^db-table:\s*(#.*)?$/.test(ohneWagen(z)),
  );
  if (behaelter < 0) return null;
  let felderZeile = -1;
  let tiefe = null;
  for (let i = behaelter + 1; i < fm.bis; i++) {
    const z = ohneWagen(zeilen[i]);
    if (z.trim() === '') continue;
    if (!/^[ \t]/.test(z)) break;
    if (tiefe === null) tiefe = einrueckung(z).length;
    if (einrueckung(z).length === tiefe && /^\s*fields:\s*(#.*)?$/.test(z)) {
      felderZeile = i;
      break;
    }
  }
  if (felderZeile < 0) return null;
  const eintraege = [];
  let strich = null;
  let ende = felderZeile + 1;
  for (let i = felderZeile + 1; i < fm.bis; i++) {
    const z = ohneWagen(zeilen[i]);
    if (z.trim() === '') continue;
    const tief = einrueckung(z).length;
    if (strich === null) {
      if (!/^\s*- /.test(z) || tief < tiefe) break;
      strich = tief;
    }
    if (tief < strich || (tief === strich && !/^\s*-( |$)/.test(z))) break;
    if (tief === strich) eintraege.push({ von: i, bis: i + 1 });
    else eintraege[eintraege.length - 1].bis = i + 1;
    ende = i + 1;
  }
  const kind = eintraege.length > 0 ? zeilen[eintraege[0].von + 1] : undefined;
  const merkmal =
    kind !== undefined && eintraege[0].bis > eintraege[0].von + 1
      ? einrueckung(kind)
      : ' '.repeat((strich === null ? tiefe + 2 : strich) + 2);
  return {
    felderZeile,
    ende,
    strich: strich === null ? ' '.repeat(tiefe + 2) : ' '.repeat(strich),
    merkmal,
    eintraege,
  };
}

function eintragsZeilen(eintrag, liste, wagen) {
  const zeilen = [`${liste.strich}- name: ${yamlText(eintrag.name)}`];
  zeilen.push(`${liste.merkmal}type: ${eintrag.type}`);
  if (eintrag.label !== undefined) zeilen.push(`${liste.merkmal}label: ${yamlText(eintrag.label)}`);
  if (eintrag.default !== undefined)
    zeilen.push(`${liste.merkmal}default: ${yamlWert(eintrag.default)}`);
  return zeilen.map((z) => z + wagen);
}

/**
 * Ändert die Feld-Liste im Dateikopf der Tabellen-Datei zeilenweise.
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {object} schritt Der Schritt.
 * @param {object} geprueft Ergebnis von `pruefeSchritt`.
 * @param {Array<string>} erwartet Die Feld-Namen in der neuen Reihenfolge.
 * @returns {{ok: true, text: string}|{ok: false, code: string}}
 */
function aendereDefinitionsText(text, schritt, geprueft, erwartet) {
  const zeilen = String(text).split('\n');
  const liste = feldListe(zeilen);
  if (liste === null) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  const wagen = String(text).includes('\r\n') ? '\r' : '';
  let neu;
  if (schritt.art === SCHEMA_ARTEN.hinzufuegen) {
    const vor =
      schritt.stelle < liste.eintraege.length ? liste.eintraege[schritt.stelle].von : liste.ende;
    const eintrag = geprueft.roh
      ? objektZeilen(geprueft.eintrag, `${liste.strich}- `, liste.merkmal).map((z) => z + wagen)
      : eintragsZeilen(geprueft.eintrag, liste, wagen);
    neu = [...zeilen.slice(0, vor), ...eintrag, ...zeilen.slice(vor)];
  } else if (geprueft.reihenfolge) {
    // 4T-002539: Die Einträge wandern in die neue Folge; Leerzeilen dazwischen bleiben stehen.
    const e = liste.eintraege;
    if (e.length !== geprueft.neu.length) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
    const mitte = [];
    geprueft.neu.forEach((alt, k) => {
      mitte.push(...zeilen.slice(e[alt].von, e[alt].bis));
      if (k < e.length - 1) mitte.push(...zeilen.slice(e[k].bis, e[k + 1].von));
    });
    neu = [...zeilen.slice(0, e[0].von), ...mitte, ...zeilen.slice(e[e.length - 1].bis)];
  } else {
    const a = liste.eintraege[Math.min(geprueft.von, geprueft.nach)];
    const b = liste.eintraege[Math.max(geprueft.von, geprueft.nach)];
    if (!a || !b) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
    neu = [
      ...zeilen.slice(0, a.von),
      ...zeilen.slice(b.von, b.bis),
      ...zeilen.slice(a.bis, b.von),
      ...zeilen.slice(a.von, a.bis),
      ...zeilen.slice(b.bis),
    ];
  }
  const ergebnis = neu.join('\n');
  // Die Gegenprobe: Der Parser muss genau die erwartete Feld-Liste lesen.
  const gelesen = parseTableDefinition(extractFrontmatter(ergebnis).data);
  const namen = gelesen.fields.map((f) => f.name);
  if (namen.length !== erwartet.length || namen.some((n, i) => n !== erwartet[i]))
    return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  // 4T-002539: Ein roher Eintrag muss genau so gelesen werden, wie er geschrieben wurde.
  if (geprueft.roh) {
    const roh = (extractFrontmatter(ergebnis).data || {})[DB_TABLE_KEY];
    const gelesenerEintrag = roh && Array.isArray(roh.fields) ? roh.fields[schritt.stelle] : null;
    if (stabil(gelesenerEintrag) !== stabil(geprueft.eintrag))
      return abgewiesen(PLAN_CODES.definitionNichtZeilenweise);
  }
  return { ok: true, text: ergebnis, definition: gelesen };
}

// --- Zellen und Karteikarten ------------------------------------------------------------

// Der Zell-Text eines übernommenen Vorgabewerts, in der Schreibweise des Typs.
function vorgabeZellText(feld) {
  if (feld.default === undefined) return null;
  if (feld.type === 'boolean') return feld.default === true ? 'x' : '';
  return String(feld.default);
}

// Die neuen Zellen eines Datensatzes: die Felder in neuer Reihenfolge, danach
// die überzähligen Zellen unverändert (E3.7).
function neueZellen(texte, altZahl, neu, neuerText) {
  const felder = neu.map((alt) => (alt < 0 ? neuerText : alt < texte.length ? texte[alt] : ''));
  return [...felder, ...texte.slice(altZahl)];
}

// Eine Datei der Tabellen-Form: alle Datensätze mit neuen Zellen, über das
// Zurückschreiben der Schreib-Schnittstelle (zeichengleich außerhalb der Datensätze).
// 4T-002537: `vollstaendig` ersetzt die Zellen ganz, damit beim Löschen eines
// Feldes keine Zelle hinten stehen bleibt (die Liste trägt die überzähligen mit).
function planeDatei(text, altFields, neuFields, neu, neuerText, vollstaendig = false) {
  const rumpf = datensatzRumpf(text);
  if (!rumpf) return { ok: true, text, datensaetze: 0 };
  const { records } = parseRecordBlock(
    rumpf.rumpf
      .split('\n')
      .map((z) => ohneWagen(z))
      .join('\n'),
    altFields,
  );
  if (records.some((r) => !r.id)) return abgewiesen(PLAN_CODES.datensatzOhneKennung);
  const operationen = records.map((r) => ({
    art: ART_AENDERN,
    id: r.id,
    zellen: neueZellen(zellTexte(r), altFields.length, neu, neuerText),
    ...(vollstaendig ? { vollstaendig: true } : {}),
  }));
  const geschrieben = schreibeDatensaetze(text, neuFields, operationen);
  if (!geschrieben.ok)
    return abgewiesen(PLAN_CODES.schreiben, { grund: geschrieben.code, id: geschrieben.id });
  return { ok: true, text: geschrieben.text, datensaetze: records.length };
}

// Nacharbeit aus dem Sicherheits-Review vom 2026-11-07: Der geschriebene Kopf
// einer Karteikarte muss genau die bisherigen Angaben lesen und dazu die neue
// (oder, trägt die Karte das Feld schon in anderer Schreibung, diese mit dem
// übernommenen Wert); jede andere Abweichung weist den Auftrag ab.
function karteGegenprobe(vorher, nachher, feld, vorgabe) {
  const alt = extractFrontmatter(vorher);
  const neu = extractFrontmatter(nachher);
  if (neu.parseError || !neu.data || typeof neu.data !== 'object' || Array.isArray(neu.data))
    return false;
  if (neu.body !== alt.body) return false;
  const altDaten = alt.data && typeof alt.data === 'object' ? alt.data : {};
  const klein = feld.name.toLowerCase();
  const vorhanden = Object.keys(altDaten).filter((k) => k.toLowerCase() === klein);
  const schluessel = vorhanden.length > 0 ? vorhanden[vorhanden.length - 1] : feld.name;
  const { [schluessel]: wert, ...rest } = neu.data;
  const { [schluessel]: _bisher, ...restVorher } = altDaten;
  if (!Object.prototype.hasOwnProperty.call(neu.data, schluessel)) return false;
  if (stabil(rest) !== stabil(restVorher)) return false;
  return zellTextAusDateikopf(feld.type, wert) === vorgabe;
}

function segmentLeseHilfe(text, neuFields) {
  const wert = formatSegmentFelder(neuFields.map((f) => f.name));
  const gebaut = ersetzeDateikopfAngaben(text, [
    { name: DB_SEGMENT_FIELDS_KEY, schreibweise: wert === null ? '' : JSON.stringify(wert) },
  ]);
  return gebaut.ok ? gebaut : abgewiesen(PLAN_CODES.schreiben, { grund: gebaut.code });
}

// 4T-002535 (F6 A, S4, S5): Umbenennen. Die Definition nennt danach den neuen
// Namen (`benenneDefinitionUm`); in der Tabellen-Form bleiben die Datensatz-Zeilen
// zeichengleich, weil die Werte über ihre Stelle zum Feld gehören, und allein die
// Lese-Hilfe der Folge-Segmente wird nachgezogen. In der Kartei-Form wird in jeder
// Karteikarte allein die Zeile mit dem alten Namen umgeschrieben; eine Karteikarte
// ohne die Angabe wird nicht geschrieben.
function planeUmbenennung(bestand, schritt, geprueft) {
  const kopf = bestand.dateien[0];
  const def = benenneDefinitionUm(kopf.text, geprueft.alt, geprueft.neuerName);
  if (!def.ok) return def;
  const definition = parseTableDefinition(extractFrontmatter(def.text).data);
  const kartei = istKarteiForm(bestand.definition);
  const dateien = [];
  const kollisionen = [];
  let geschrieben = 0;
  let datensaetze = 0;
  for (const datei of bestand.dateien) {
    let text = datei.kopf ? def.text : datei.text;
    if (datei.karteikarte === true) {
      datensaetze += 1;
      const um = benenneDateikopfAngabeUm(datei.text, geprueft.alt, geprueft.neuerName);
      if (!um.ok) {
        if (um.code !== KARTEIKARTE_SCHREIBEN_CODES.nameVorhanden)
          return abgewiesen(PLAN_CODES.schreiben, { grund: um.code, datei: datei.pfad });
        kollisionen.push(datei.pfad);
        continue;
      }
      // Trägt die Karteikarte die Angabe schon in der neuen Schreibweise, bleibt sie.
      if (!um.geaendert || um.text === datei.text) continue;
      text = um.text;
      geschrieben += 1;
    } else if (!kartei) datensaetze += datei.records.size;
    if (!datei.kopf && datei.karteikarte !== true) {
      const hilfe = segmentLeseHilfe(text, definition.fields);
      if (!hilfe.ok) return { ...hilfe, datei: datei.pfad };
      text = hilfe.text;
    }
    if (text !== datei.text) {
      const rolle = datei.kopf ? 'kopf' : datei.karteikarte === true ? 'karte' : 'segment';
      dateien.push({ pfad: datei.pfad, gelesen: datei.text, neu: text, rolle });
    }
  }
  if (kollisionen.length > 0)
    return abgewiesen(PLAN_CODES.karteikarteFuehrtNamen, {
      feld: geprueft.neuerName,
      dateien: kollisionen,
    });
  return {
    ok: true,
    dateien,
    definition,
    eintraege: definitionsEintraege(kopf.text, def.text),
    datensaetze,
    geschriebeneDatensaetze: geschrieben,
    vorgaben: 0,
    vorgabeAngebot: false,
    kartei,
    beschreibung: schrittBeschreibung(schritt, bestand.fields),
  };
}

/**
 * Plant einen Schema-Auftrag über den ganzen Bestand einer Tabelle.
 *
 * @param {object} p
 * @param {object} p.bestand Ergebnis von `leseTabellenBestand` (Kopf-Datei,
 *   Segmente, Karteikarten mit Text und Pfad).
 * @param {object} p.schritt Der Änderungs-Schritt.
 * @param {boolean} [p.vorgabeUebernehmen] F3 B: den Vorgabewert in die
 *   vorhandenen Datensätze übernehmen.
 * @returns {{ok: true, dateien: Array<{pfad: string, gelesen: string, neu: string,
 *   rolle: string}>, definition: object, eintraege: Array<object>, datensaetze:
 *   number, geschriebeneDatensaetze: number, vorgaben: number, vorgabeAngebot:
 *   boolean, kartei: boolean, beschreibung: object}|{ok: false, code: string}}
 */
function planeSchemaAenderung({ bestand, schritt, vorgabeUebernehmen = false }) {
  const altFields = bestand.fields;
  const geprueft = pruefeSchritt(altFields, schritt);
  if (!geprueft.ok) return geprueft;
  if (schritt.art === SCHEMA_ARTEN.umbenennen) return planeUmbenennung(bestand, schritt, geprueft);
  const neueNamen = geprueft.neu.map((alt) =>
    alt < 0 ? geprueft.eintrag.name : altFields[alt].name,
  );
  const kopf = bestand.dateien[0];
  const def = aendereDefinitionsText(kopf.text, schritt, geprueft, neueNamen);
  if (!def.ok) return def;
  const neuFields = def.definition.fields;
  const kartei = istKarteiForm(bestand.definition);
  const neuesFeld = geprueft.feld || null;
  const vorgabe = neuesFeld ? vorgabeZellText(neuesFeld) : null;
  const uebernehmen = vorgabeUebernehmen === true && vorgabe !== null;
  const karteikarten = bestand.dateien.filter((d) => d.karteikarte === true);
  const datensaetze = kartei
    ? karteikarten.length
    : bestand.dateien.reduce((n, d) => n + d.records.size, 0);

  const dateien = [];
  let geschrieben = 0;
  for (const datei of bestand.dateien) {
    if (datei.karteikarte === true) {
      if (!uebernehmen) continue;
      const gebaut = ersetzeDateikopfAngaben(datei.text, [
        { name: neuesFeld.name, schreibweise: wertSchreibweise(neuesFeld.type, vorgabe) },
      ]);
      if (!gebaut.ok) return abgewiesen(PLAN_CODES.schreiben, { grund: gebaut.code });
      if (!karteGegenprobe(datei.text, gebaut.text, neuesFeld, vorgabe))
        return abgewiesen(PLAN_CODES.schreiben, { grund: 'gegenprobe', datei: datei.pfad });
      dateien.push({ pfad: datei.pfad, gelesen: datei.text, neu: gebaut.text, rolle: 'karte' });
      geschrieben += 1;
      continue;
    }
    let text = datei.kopf ? def.text : datei.text;
    if (!kartei) {
      const zellen = planeDatei(
        text,
        altFields,
        neuFields,
        geprueft.neu,
        uebernehmen ? vorgabe : '',
      );
      if (!zellen.ok) return { ...zellen, datei: datei.pfad };
      text = zellen.text;
      geschrieben += zellen.datensaetze;
    }
    if (!datei.kopf) {
      const hilfe = segmentLeseHilfe(text, neuFields);
      if (!hilfe.ok) return { ...hilfe, datei: datei.pfad };
      text = hilfe.text;
    }
    if (text !== datei.text)
      dateien.push({
        pfad: datei.pfad,
        gelesen: datei.text,
        neu: text,
        rolle: datei.kopf ? 'kopf' : 'segment',
      });
  }
  const beschreibung = schrittBeschreibung(schritt, altFields);
  // 4T-002541 (M5): Die Übernahme reist im Schritt mit, wenn sie Datensätze traf.
  if (uebernehmen && datensaetze > 0) beschreibung.angaben.vorgabeUebernommen = true;
  return {
    ok: true,
    dateien,
    definition: def.definition,
    eintraege: definitionsEintraege(kopf.text, def.text),
    datensaetze,
    geschriebeneDatensaetze: geschrieben,
    vorgaben: uebernehmen ? datensaetze : 0,
    vorgabeAngebot: vorgabe !== null && datensaetze > 0,
    kartei,
    beschreibung,
  };
}

module.exports = {
  SCHEMA_ARTEN,
  RICHTUNGEN,
  PLAN_CODES,
  pruefeSchritt,
  schrittBeschreibung,
  aendereDefinitionsText,
  planeSchemaAenderung,
  feldListe,
  // 4T-002537: Zellen und Lese-Hilfe für das Löschen.
  planeDatei,
  segmentLeseHilfe,
};
