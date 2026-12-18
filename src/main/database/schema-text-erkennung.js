// 4T-002539 (Epic 3E-000267, F2 A, S11, O14): Die Erkennung einer im Text
// geänderten Feld-Liste — aus dem gespeicherten und dem neuen Text einer
// Tabellen-Datei die Änderungen in der Sprache der Schema-Schritte.
//
// **Dieselbe Gestalt wie an der Naht.** Jede erkannte Änderung ist eine
// Schritt-Beschreibung `{art, angaben}`, wie die Arten des Schema-Auftrags sie
// an die Naht des Schema-Schritts geben (`schema-auftrag-plan.js`,
// `schema-schritt-eintrag.js`). Die Reihenfolge ist fest: umbenennen, löschen,
// hinzufügen, umsortieren, Typ wechseln, Pflicht-Angabe setzen. Ein Feld heißt
// beim Löschen nach seinem alten Namen, bei Typ und Pflicht-Angabe nach seinem
// neuen, weil das Umbenennen in dieser Folge zuerst kommt.
//
// **Umbenennen nach S11.** Als Umbenennen gilt eine Änderung nur, wenn genau ein
// Name verschwindet und genau einer entsteht, beide an derselben Stelle der
// Feld-Liste und bei gleichem Typ; jede andere Abweichung ist «entfernt und
// hinzugefügt». Namen werden wie überall ohne Rücksicht auf die Schreibung
// verglichen; ein Name, der sich nur in der Schreibung ändert, ist ein Umbenennen
// (O14).
//
// **Verschiebend** ist eine Änderung, nach der vorhandene Werte bei einem anderen
// Feld gelesen würden. Werte, die danach keinem Feld mehr zugeordnet sind (ein
// in der Kartei-Form gelöschtes oder am Ende der Tabellen-Form entferntes Feld),
// verschieben nichts: Sie bleiben stehen, und die Konsistenz-Prüfung meldet sie
// als unbekannte Angaben (F2 A, Entwurf E-B). In der
// Tabellen-Form stehen die Zellen nach der Stelle des Feldes; verschiebend ist
// es dort genau dann, wenn an einer Stelle, die der gespeicherte Stand belegt,
// danach ein anderes Feld steht als dessen Fortsetzung (dasselbe Feld oder das
// umbenannte). Das trifft ein in der Mitte entferntes oder eingefügtes Feld, jede
// geänderte Reihenfolge und ein Feld, das an derselben Stelle durch ein anderes
// ersetzt wird («entfernt und hinzugefügt» nach S11): Die Werte des entfernten
// stünden sonst still unter dem neuen. Ein am Ende angefügtes oder entferntes
// Feld belegt keine solche Stelle neu. In der Kartei-Form stehen die Werte unter
// dem Namen des Feldes im Dateikopf der Karteikarte und werden ohne Rücksicht auf
// die Schreibung gelesen (`karteikartenWerte` in `karteikarte.js`); verschiebend
// ist dort genau ein Umbenennen, das mehr als die Schreibung ändert. Maßgeblich
// ist die Ablage-Form des gespeicherten Stands, denn in ihr liegen die Daten.
//
// **Was nicht zählt.** Verglichen wird in der stabilen Form des Schutzes der
// Definition: Einrückung, Anführungszeichen und die Reihenfolge der Angaben
// eines Feldes ändern nichts; `lastId` und `schemaSteps` zählen nie. Was keine
// der sechs Arten ist (etwa eine Beschriftung, eine Pflicht-Angabe, die entfällt,
// oder eine Angabe des Behälters), meldet `sonstige`.
//
// Reine Funktion; sie liest und schreibt keine Datei.
'use strict';

const { DB_TABLE_KEY, datenbankMarken } = require('../../shared/database/behaelter');
const {
  DB_DEFAULT_COLUMN_TYPE,
  istKarteiForm,
  parseTableDefinition,
} = require('../../shared/database/table-definition.js');
const { DB_SCHEMA_STEPS_KEY } = require('../../shared/database/schema-schritte.js');
const { stabil, frontmatterVon } = require('./definitions-schutz.js');

// Die Namen der Arten wie in `SCHEMA_ARTEN` (`schema-auftrag-plan.js`); hier als
// Zeichenketten, weil jenes Modul den Planungs-Bestand mitbringt.
const ARTEN = Object.freeze({
  umbenennen: 'renameField',
  loeschen: 'deleteField',
  hinzufuegen: 'addField',
  verschieben: 'moveField',
  typWechsel: 'changeType',
  pflicht: 'setRequired',
});

const VERWEIS_TYP = 'record';
const OPTIONEN = 'options';
const ZIEL_ANGABE = 'table';
const EIGENE_ANGABEN = ['name', 'type', 'required'];

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function klein(name) {
  return String(name).toLowerCase();
}

function typVon(eintrag) {
  return typeof eintrag.type === 'string' && eintrag.type !== ''
    ? eintrag.type
    : DB_DEFAULT_COLUMN_TYPE;
}

function ohne(objekt, schluessel) {
  const rest = { ...objekt };
  for (const s of schluessel) delete rest[s];
  return rest;
}

// Der Behälter und seine Feld-Liste, wenn sie sich lesen lassen: ein Objekt mit
// einer Liste von Einträgen, je mit einem Namen, und kein Name doppelt.
function leseBehaelter(text) {
  const fm = frontmatterVon(text);
  if (!fm.lesbar || !datenbankMarken(fm.data).includes('table')) return null;
  const behaelter = fm.data[DB_TABLE_KEY];
  if (!istObjekt(behaelter) || !Array.isArray(behaelter.fields)) return null;
  const felder = behaelter.fields;
  const namen = new Set();
  for (const eintrag of felder) {
    if (!istObjekt(eintrag) || typeof eintrag.name !== 'string' || eintrag.name.trim() === '')
      return null;
    if (namen.has(klein(eintrag.name))) return null;
    namen.add(klein(eintrag.name));
  }
  return { data: fm.data, behaelter, felder };
}

// Die Paare der Felder, die vorher und nachher bestehen, und die übrigen.
function paare(alt, neu) {
  const neuIndex = new Map(neu.map((e, i) => [klein(e.name), i]));
  const altIndex = new Map(alt.map((e, i) => [klein(e.name), i]));
  const liste = [];
  alt.forEach((e, i) => {
    if (neuIndex.has(klein(e.name))) liste.push({ von: i, nach: neuIndex.get(klein(e.name)) });
  });
  let weg = alt.map((_e, i) => i).filter((i) => !neuIndex.has(klein(alt[i].name)));
  let dazu = neu.map((_e, i) => i).filter((i) => !altIndex.has(klein(neu[i].name)));
  // S11: genau einer weg, genau einer dazu, an derselben Stelle, bei gleichem Typ.
  if (
    weg.length === 1 &&
    dazu.length === 1 &&
    weg[0] === dazu[0] &&
    typVon(alt[weg[0]]) === typVon(neu[dazu[0]])
  ) {
    liste.push({ von: weg[0], nach: dazu[0] });
    weg = [];
    dazu = [];
  }
  liste.sort((a, b) => a.nach - b.nach);
  return { liste, weg, dazu };
}

// Tabellen-Form: Steht an einer Stelle, die der gespeicherte Stand belegt, danach
// ein anderes Feld als dessen Fortsetzung?
function stelleNeuBelegt(liste, altLaenge, neuLaenge) {
  const vonNach = new Map(liste.map((p) => [p.nach, p.von]));
  for (let j = 0; j < Math.min(altLaenge, neuLaenge); j++) if (vonNach.get(j) !== j) return true;
  return false;
}

// Die Angaben, die beim Typ-Wechsel entfallen sind: Angaben des alten Eintrags,
// die der neue nicht mehr trägt, dazu entfallene Optionen als `options.<Name>`.
function entfalleneAngaben(altRest, neuRest) {
  const entfallen = Object.keys(altRest).filter((s) => s !== OPTIONEN && !(s in neuRest));
  const ao = istObjekt(altRest[OPTIONEN]) ? altRest[OPTIONEN] : {};
  const no = istObjekt(neuRest[OPTIONEN]) ? neuRest[OPTIONEN] : {};
  for (const s of Object.keys(ao)) if (!(s in no)) entfallen.push(`${OPTIONEN}.${s}`);
  return entfallen;
}

// Vergleichs-Form eines Eintrags ohne die Angaben, die eine Art schon erklärt.
function restForm(rest, entfallen, mitZiel) {
  const form = ohne(rest, entfallen);
  if (istObjekt(form[OPTIONEN])) {
    const optionen = ohne(
      form[OPTIONEN],
      entfallen
        .filter((s) => s.startsWith(`${OPTIONEN}.`))
        .map((s) => s.slice(OPTIONEN.length + 1)),
    );
    if (mitZiel) delete optionen[ZIEL_ANGABE];
    if (Object.keys(optionen).length === 0) delete form[OPTIONEN];
    else form[OPTIONEN] = optionen;
  }
  return stabil(form);
}

// Die Änderungen eines Feldes, das vorher und nachher besteht.
function aenderungenDesPaares(a, n, ergebnis) {
  const altRest = ohne(a, EIGENE_ANGABEN);
  const neuRest = ohne(n, EIGENE_ANGABEN);
  const altTyp = typVon(a);
  const neuTyp = typVon(n);
  let entfallen = [];
  if (altTyp !== neuTyp) {
    entfallen = entfalleneAngaben(altRest, neuRest);
    const opt = istObjekt(n[OPTIONEN]) ? n[OPTIONEN] : {};
    const ziel =
      neuTyp === VERWEIS_TYP && typeof opt[ZIEL_ANGABE] === 'string' ? opt[ZIEL_ANGABE] : null;
    const angaben = { feld: n.name, alt: altTyp, neu: neuTyp, ziel, entfallen };
    ergebnis.typWechsel.push({ art: ARTEN.typWechsel, angaben });
  }
  // Pflicht-Angabe gesetzt ist eine Art; jede andere Änderung der Angabe nicht.
  if (a.required !== true && n.required === true)
    ergebnis.pflicht.push({ art: ARTEN.pflicht, angaben: { feld: n.name } });
  else if (stabil(a.required) !== stabil(n.required)) ergebnis.sonstige = true;
  const mitZiel = altTyp !== neuTyp && neuTyp === VERWEIS_TYP;
  if (restForm(altRest, entfallen, mitZiel) !== restForm(neuRest, [], mitZiel))
    ergebnis.sonstige = true;
}

/**
 * Erkennt die Änderungen der Feld-Liste zwischen zwei Text-Ständen einer
 * Tabellen-Datei.
 *
 * @param {string|null} alterText Der gespeicherte Stand (null bei neuer Datei).
 * @param {string} neuerText Der Stand, der gespeichert werden soll.
 * @returns {null|{form: 'tabelle'|'kartei', ablageForm: {alt: string, neu: string}|null,
 *   aenderungen: Array<{art: string, angaben: object}>, sonstige: boolean,
 *   verschiebend: boolean}} null, wenn
 *   einer der Stände keine Tabellen-Datei mit lesbarer Feld-Liste ist (auch bei
 *   einer neuen Datei); sonst die Änderungen in fester Reihenfolge.
 */
function erkenneTextAenderungen(alterText, neuerText) {
  if (typeof alterText !== 'string' || typeof neuerText !== 'string') return null;
  const alt = leseBehaelter(alterText);
  const neu = leseBehaelter(neuerText);
  if (!alt || !neu) return null;
  const kartei = istKarteiForm(parseTableDefinition(alt.data));
  const { liste, weg, dazu } = paare(alt.felder, neu.felder);
  const ergebnis = { typWechsel: [], pflicht: [], sonstige: false };
  const umbenennen = [];
  for (const p of liste) {
    const a = alt.felder[p.von];
    const n = neu.felder[p.nach];
    if (a.name !== n.name)
      umbenennen.push({ art: ARTEN.umbenennen, angaben: { feld: a.name, neu: n.name } });
    aenderungenDesPaares(a, n, ergebnis);
  }
  const loeschen = weg.map((i) => ({ art: ARTEN.loeschen, angaben: { feld: alt.felder[i].name } }));
  const hinzufuegen = dazu.map((i) => ({
    art: ARTEN.hinzufuegen,
    angaben: {
      feld: JSON.parse(JSON.stringify(neu.felder[i])),
      stelle: i,
      nach: i > 0 ? neu.felder[i - 1].name : null,
    },
  }));
  // Umsortiert ist, wenn die gemeinsamen Felder in anderer Folge stehen.
  const folge = liste.map((p) => p.von);
  const umsortiert = folge.some((v, i) => i > 0 && v < folge[i - 1]);
  const verschieben = umsortiert
    ? [{ art: ARTEN.verschieben, angaben: { reihenfolge: neu.felder.map((e) => e.name) } }]
    : [];
  const ausgenommen = ['fields', 'lastId', DB_SCHEMA_STEPS_KEY];
  if (stabil(ohne(alt.behaelter, ausgenommen)) !== stabil(ohne(neu.behaelter, ausgenommen)))
    ergebnis.sonstige = true;
  const verschiebend = kartei
    ? umbenennen.some((u) => klein(u.angaben.feld) !== klein(u.angaben.neu))
    : stelleNeuBelegt(liste, alt.felder.length, neu.felder.length);
  // 4T-002638 (Schritt 5): eine geänderte Ablage-Form als eigene Angabe. Maßgeblich
  // ist die gelesene Form, nicht der Wortlaut: Ein unbekannter Wert gilt wie beim
  // Lesen als Tabellen-Form und wechselt nichts.
  const neuKartei = istKarteiForm(parseTableDefinition(neu.data));
  const ablageForm =
    neuKartei !== kartei
      ? { alt: kartei ? 'kartei' : 'tabelle', neu: neuKartei ? 'kartei' : 'tabelle' }
      : null;
  return {
    form: kartei ? 'kartei' : 'tabelle',
    ablageForm,
    aenderungen: [
      ...umbenennen,
      ...loeschen,
      ...hinzufuegen,
      ...verschieben,
      ...ergebnis.typWechsel,
      ...ergebnis.pflicht,
    ],
    sonstige: ergebnis.sonstige,
    verschiebend,
  };
}

module.exports = { erkenneTextAenderungen, TEXT_ARTEN: ARTEN };
