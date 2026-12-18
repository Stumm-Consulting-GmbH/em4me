// 4T-002400 (Epic 3E-000267, F2 A, F8 B, S7, E10.1, E10.16): Der gemeinsame
// Erzeuger des Definitions-Belegs — genau ein Beleg der Art `definition` je
// Änderung der Tabellen-Definition, an der Beleg-Datei der Tabellen-Datei, in
// beiden Ablage-Formen.
//
// **Ein Erzeuger für alle Aufrufer.** Das Speichern im Editor (`file:save`,
// `file:saveAs`) und das Ersetzen im Bereich rufen ihn über
// `erzeugeDefinitionsBelegBeimSpeichern`; der Schema-Auftrag des geführten Wegs
// (`schema-auftrag.js`) baut über `baueDefinitionsBeleg` denselben Text, unter
// der Marke des Absichts-Protokolls (S1). Eine zweite Bauart desselben Belegs wäre die Stelle,
// an der die Spur später zwei Gestalten hätte.
//
// **Die Gestalt nach S7.** Art `definition` ohne Datensatz-Kennung; als
// berührte Felder die geänderten Einträge der Definition mit altem und neuem
// Stand, je in einer Zeile. Ein Feld heißt im Beleg nach seinem Namen zum
// Zeitpunkt der Änderung (E10.3), sein Stand ist «Position: stabile Form des
// Eintrags», damit auch ein Umsortieren als Änderung lesbar bleibt. Die übrigen
// Angaben des Behälters (`key`, `display`, `storage` …) stehen unter
// `db-table.<Angabe>`; der Hochwasserstand `lastId` fehlt wie im Schutz der
// Definition, weil ihn die Anwendung führt und nicht der Autor.
//
// **Zusätzliche Angaben am Marker, additiv** (S7, F8 B): `records` (Zahl der
// geschriebenen Datensätze), `step` (Nummer des Schema-Schritts) und `values`
// (Zahl der bewahrten Werte am Ende der Feld-Liste, je als Tripel
// «Kennung Feld», alter Wert, kein neuer Wert). Ein Leser ohne Kenntnis dieser
// Angaben liest den Beleg weiter, weil `change-record.js` unbekannte Angaben am
// Marker erhält und die Vollständigkeits-Probe `3 × n + 2` unverändert gilt.
// Fehlt `records`, hat der Vorgang keinen Datensatz geschrieben; so beim
// Speichern im Editor, das allein die Definition schreibt.
//
// **Angefügt wird unter der Sperre der Beleg-Datei**, darunter wird die
// Vorgangs-Kennung aus dem Zähler der Datenbank gezogen (Sperr-Ordnung: die
// Zähler-Sperre zuletzt). Ein Anfüge-Aufruf, kein Lesen davor (E10.7).
//
// **Benannte Abweichung** (F2 A): Der Beleg beim Speichern entsteht außerhalb
// der Schreib-Schnittstelle; der rote Faden von E10 wird im Abschluss des Epics
// fortgeschrieben.
//
// Im Aus-Zustand der Erweiterung «Datenbank» erkennt und belegt das Speichern
// nichts (Muster `definitions-schutz.js`).
'use strict';

const { frischerDateizugriff } = require('../documents/frisch-lesen.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter');
const { ATTR_RE } = require('../../shared/database/record-block.js');
const {
  ART_DEFINITION,
  anfuegeText,
  baueBeleg,
  zeitpunktAus,
} = require('../../shared/database/change-record.js');
const { herkunftsFelder } = require('../documents/mdd-herkunft.js');
const { ermittleHerkunft } = require('../herkunft.js');
const { ART_CHANGE_LOG } = require('./lock-store.js');
const { belegPfadFuer } = require('./change-log.js');
const { zieheVorgang } = require('./vorgangs-kennung.js');
const { vergleicheDefinition, stabil, frontmatterVon } = require('./definitions-schutz.js');
const { erkenneTextAenderungen } = require('./schema-text-erkennung.js');

// Die Angaben am Marker. Englisch wie die übrigen Angaben des Belegs, weil die
// Datei weitergegeben werden kann und eine Notation nicht übersetzt wird.
const ATTR_RECORDS = 'records';
const ATTR_STEP = 'step';
// 4T-002539 (S7, E-E): Trägt ein Speichern mehrere Schritte ein, nennt `step` den
// ersten und `lastStep` den letzten; die Nummern dazwischen sind lückenlos.
const ATTR_LAST_STEP = 'lastStep';
const ATTR_VALUES = 'values';
// 4T-002534 (F3 B): Zahl der Datensätze, in die ein Vorgabewert übernommen wurde.
const ATTR_DEFAULTS = 'defaults';
// 4T-002536 (F7 A): Zahl der Werte, die nach einem Typ-Wechsel im neuen Typ
// ungültig sind; geschrieben auch bei null, weil sie der Umfang des Wechsels ist.
const ATTR_INVALID = 'invalid';
// 4T-002536: alter und neuer Typ, ausdrücklich, weil ein Eintrag ohne `type` den
// Vorgabe-Typ trägt und sein Stand ihn dann nicht nennt.
const ATTR_FROM_TYPE = 'fromType';
const ATTR_TO_TYPE = 'toType';
const TYP_WORT = /^[a-z]+$/;
// 4T-002537 (F8 B): Zahl der Werte, die ein gelöschtes Feld trug; geschrieben auch
// bei null, weil sie der Umfang der Löschung ist und die Löschung kennzeichnet.
const ATTR_REMOVED = 'removed';
// 4T-002538 (F9 A): Zahl der Datensätze, die eine gesetzte Pflicht-Angabe
// regelwidrig macht; geschrieben auch bei null, weil sie der Umfang ist.
const ATTR_NON_COMPLIANT = 'nonCompliant';
// Nacharbeit vom 2026-11-05 (4T-002534): die Art des Schema-Auftrags und das
// betroffene Feld, ausdrücklich, weil der Vergleich der Einträge die Stelle
// mitzählt und ein Hinzufügen in der Mitte sonst alle verschobenen Felder nennt.
// Beim Umbenennen dazu der neue Name. Ein älterer Leser erhält die Angaben als
// ungedeuteten Rest; ein Beleg ohne sie wird gedeutet wie bisher.
const ATTR_ACTION = 'action';
const ATTR_FIELD = 'field';
const ATTR_NEW_NAME = 'newName';
const AENDERUNGS_ARTEN = new Set([
  'addField',
  'moveField',
  'renameField',
  'changeType',
  'deleteField',
  'setRequired',
]);
// Ein Name am Marker: `%`, `"` und Zeilenenden als Prozent-Folge, weil der
// Marker seine Werte in doppelten Anführungszeichen auf einer Zeile führt.
function nameAlsAngabe(name) {
  return String(name).replace(
    /[%"\r\n]/g,
    (z) => `%${z.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
}
function nameAusAngabe(roh) {
  if (typeof roh !== 'string' || roh === '') return null;
  return roh.replace(/%(25|22|0D|0A)/gi, (_z, hex) => String.fromCharCode(parseInt(hex, 16)));
}

// Präfix der Einträge, die keine Felder sind. Ein Feld trägt seinen Namen
// ohne Präfix, eine Angabe des Behälters den Namen des Behälters davor.
const ANGABE_PRAEFIX = `${DB_TABLE_KEY}.`;

// Die Einträge des Behälters, die nicht verglichen werden: der Hochwasserstand
// (Begründung im Schutz der Definition) und die Feld-Liste, die je Feld
// verglichen wird.
const HOCHWASSER = 'lastId';
const FELDER = 'fields';

// Die Arten eines Eintrags in der Deutung.
const EINTRAG_ARTEN = Object.freeze({
  hinzugefuegt: 'hinzugefuegt',
  geaendert: 'geaendert',
  entfernt: 'entfernt',
});

const BELEG_CODES = Object.freeze({
  pfad: 'definitionsBelegPfadFehlt',
  wurzel: 'definitionsBelegWurzelFehlt',
  ungueltig: 'definitionsBelegUngueltig',
  ohneSperre: 'definitionsBelegOhneSperre',
  gesperrt: 'definitionsBelegGesperrt',
  vorgang: 'definitionsBelegVorgangFehlt',
  anfuegen: 'definitionsBelegAnfuegenFehlgeschlagen',
  fehler: 'definitionsBelegFehler',
});

// Wartezeiten bei belegter Sperre, kürzer als bei der Schreib-Schnittstelle
// (`record-auftrag.js`), weil hier kein Anwender vor einer Maske wartet, sondern
// ein gelungenes Speichern seine Spur nachträgt. Summe rund 1,5 Sekunden.
const WARTE_ABSTAENDE_MS = Object.freeze([10, 20, 40, 80, 160, 320, 500, 500]);

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function fehler(code, error) {
  return { ok: false, code, error };
}

function alsText(err) {
  return err && err.message ? err.message : String(err);
}

function schlafe(ms) {
  return new Promise((fertig) => setTimeout(fertig, ms));
}

// --- Einträge der Definition ---------------------------------------------------------

// Der Behälter eines Textes: `null` bei fehlendem, `undefined` bei unlesbarem
// Frontmatter, sonst der ausgelegte Wert.
function behaelterAus(text) {
  const fm = frontmatterVon(text);
  if (!fm.lesbar) return undefined;
  if (!fm.data || fm.data[DB_TABLE_KEY] === undefined) return null;
  return fm.data[DB_TABLE_KEY];
}

// Ohne den Hochwasserstand, wie im Vergleich des Schutzes.
function ohneHochwasser(wert) {
  if (!istObjekt(wert)) return wert;
  const { [HOCHWASSER]: _hochwasser, ...rest } = wert;
  return rest;
}

// Die Feld-Liste als Karte nach Namen ohne Rücksicht auf die Schreibung, wie
// `table-definition.js` Felder führt; null, wenn die Liste nicht aus benannten,
// eindeutigen Einträgen besteht. Dann wird sie als Ganzes verglichen.
function feldKarte(liste) {
  if (liste === undefined) return new Map();
  if (!Array.isArray(liste)) return null;
  const karte = new Map();
  for (let i = 0; i < liste.length; i++) {
    const feld = liste[i];
    if (!istObjekt(feld) || typeof feld.name !== 'string' || feld.name.trim() === '') return null;
    const schluessel = feld.name.toLowerCase();
    if (karte.has(schluessel)) return null;
    karte.set(schluessel, { name: feld.name, text: `${i + 1}: ${stabil(feld)}` });
  }
  return karte;
}

function feldEintraege(altListe, neuListe) {
  const alt = feldKarte(altListe);
  const neu = feldKarte(neuListe);
  if (alt === null || neu === null) {
    const a = altListe === undefined ? null : stabil(altListe);
    const n = neuListe === undefined ? null : stabil(neuListe);
    return a === n ? [] : [{ name: `${ANGABE_PRAEFIX}${FELDER}`, alt: a, neu: n }];
  }
  const eintraege = [];
  for (const [schluessel, a] of alt) {
    const n = neu.get(schluessel);
    if (!n) eintraege.push({ name: a.name, alt: a.text, neu: null });
    else if (n.text !== a.text) eintraege.push({ name: n.name, alt: a.text, neu: n.text });
  }
  for (const [schluessel, n] of neu) {
    if (!alt.has(schluessel)) eintraege.push({ name: n.name, alt: null, neu: n.text });
  }
  return eintraege;
}

/**
 * Die geänderten Einträge der Definition zwischen zwei Ständen einer
 * Tabellen-Datei, in der Gestalt der berührten Felder eines Belegs.
 *
 * Reine Funktion. Verglichen wird wie im Schutz der Definition (ausgelegter
 * Behälter, stabile Form, ohne `lastId`); eine andere Einrückung oder
 * Reihenfolge der Angaben ergibt deshalb keinen Eintrag.
 *
 * @param {string|null} alterText Gespeicherter Stand (null bei neuer Datei).
 * @param {string|null} neuerText Neuer Stand.
 * @returns {Array<{name: string, alt: string|null, neu: string|null}>}
 */
function definitionsEintraege(alterText, neuerText) {
  const alt = behaelterAus(alterText);
  const neu = behaelterAus(neuerText);
  // Fehlt der Behälter auf einer Seite, ist er unlesbar oder keine Abbildung,
  // steht er als Ganzes im Beleg: Einzelne Einträge gibt es dann nicht.
  if (!istObjekt(alt) || !istObjekt(neu)) {
    // Fehlend und unlesbar stehen beide als fehlender Stand: Der Beleg sagt,
    // dass keine auslegbare Definition dastand, nicht warum.
    const a = alt === null || alt === undefined ? null : stabil(ohneHochwasser(alt));
    const n = neu === null || neu === undefined ? null : stabil(ohneHochwasser(neu));
    return a === n ? [] : [{ name: DB_TABLE_KEY, alt: a, neu: n }];
  }
  const eintraege = feldEintraege(alt[FELDER], neu[FELDER]);
  const angaben = new Set([...Object.keys(alt), ...Object.keys(neu)]);
  angaben.delete(FELDER);
  angaben.delete(HOCHWASSER);
  for (const angabe of [...angaben].sort()) {
    const a = alt[angabe] === undefined ? null : stabil(alt[angabe]);
    const n = neu[angabe] === undefined ? null : stabil(neu[angabe]);
    if (a !== n) eintraege.push({ name: `${ANGABE_PRAEFIX}${angabe}`, alt: a, neu: n });
  }
  return eintraege;
}

// --- Bauen und Deuten ------------------------------------------------------------------

function nichtNegativ(wert, name) {
  if (wert === undefined || wert === null) return null;
  if (typeof wert !== 'number' || !Number.isSafeInteger(wert) || wert < 0)
    throw new Error(`definitions-beleg: ${name} ist keine nicht-negative ganze Zahl.`);
  return wert;
}

// Die Angaben der Änderung am Marker, oder keine.
function aenderungsAngaben(aenderung) {
  if (aenderung === undefined || aenderung === null) return [];
  const e = istObjekt(aenderung) ? aenderung : {};
  if (!AENDERUNGS_ARTEN.has(e.art))
    throw new Error('definitions-beleg: aenderung nennt keine Art eines Schema-Auftrags.');
  // N4 (4T-002539): Ein Umsortieren mit voller Reihenfolge hat kein einzelnes
  // Feld; es trägt die Art ohne `field`, die Felder sind die Einträge des Belegs.
  if (e.art === 'moveField' && e.feld === undefined) return [`${ATTR_ACTION}="${e.art}"`];
  if (typeof e.feld !== 'string' || e.feld.trim() === '')
    throw new Error('definitions-beleg: aenderung nennt kein Feld.');
  const zusatz = [`${ATTR_ACTION}="${e.art}"`, `${ATTR_FIELD}="${nameAlsAngabe(e.feld)}"`];
  if (e.art === 'renameField') {
    if (typeof e.neuerName !== 'string' || e.neuerName.trim() === '')
      throw new Error('definitions-beleg: aenderung nennt keinen neuen Namen.');
    zusatz.push(`${ATTR_NEW_NAME}="${nameAlsAngabe(e.neuerName)}"`);
  }
  return zusatz;
}

// F8 B: Die entfernten Werte als Tripel am Ende der Feld-Liste. Der Name trägt
// Kennung und Feld, getrennt durch das erste Leerzeichen; eine Kennung enthält
// keines.
function werteTripel(liste) {
  if (liste === undefined || liste === null) return [];
  if (!Array.isArray(liste)) throw new Error('definitions-beleg: entfernteWerte ist keine Liste.');
  return liste.map((w, i) => {
    const e = istObjekt(w) ? w : {};
    if (typeof e.kennung !== 'string' || !/^\S+$/.test(e.kennung))
      throw new Error(`definitions-beleg: Wert ${i + 1} trägt keine Kennung.`);
    if (typeof e.feld !== 'string' || e.feld.trim() === '')
      throw new Error(`definitions-beleg: Wert ${i + 1} nennt kein Feld.`);
    if (typeof e.wert !== 'string')
      throw new Error(`definitions-beleg: Wert ${i + 1} ist kein Zell-Text.`);
    return { name: `${e.kennung} ${e.feld}`, alt: e.wert, neu: null };
  });
}

/**
 * Baut den Definitions-Beleg und seinen Anfüge-Text, ohne zu schreiben.
 *
 * @param {object} angaben
 * @param {Array<{name: string, alt?: string|null, neu?: string|null}>} angaben.eintraege
 *   Die geänderten Einträge der Definition (mindestens einer).
 * @param {string|number} angaben.vorgang Vorgangs-Kennung aus dem Zähler.
 * @param {string} angaben.zeitpunkt UTC, sekundengenau.
 * @param {{benutzer?: string, rechner?: string}} [angaben.herkunft]
 * @param {number} [angaben.datensaetze] Zahl der geschriebenen Datensätze.
 * @param {number} [angaben.schritt] Nummer des Schema-Schritts, sofern einer entsteht.
 * @param {number} [angaben.schrittBis] 4T-002539: Nummer des letzten von mehreren
 *   Schritten eines Speicherns; fehlt bei einem einzigen.
 * @param {Array<{kennung: string, feld: string, wert: string}>} [angaben.entfernteWerte]
 *   F8 B: die entfernten Werte je Datensatz.
 * @param {number} [angaben.vorgaben] 4T-002534 (F3 B): Zahl der Datensätze, in die
 *   ein Vorgabewert übernommen wurde.
 * @param {number} [angaben.ungueltig] 4T-002536 (F7 A): Zahl der im neuen Typ
 *   ungültigen Werte nach einem Typ-Wechsel.
 * @param {{alt: string, neu: string}} [angaben.typen] 4T-002536: alter und neuer Typ.
 * @param {number} [angaben.entfernt] 4T-002537 (F8 B): Zahl der entfernten Werte
 *   eines gelöschten Feldes.
 * @param {{art: string, feld: string, neuerName?: string}} [angaben.aenderung]
 *   Nacharbeit 4T-002534: Art des Schema-Auftrags und betroffenes Feld.
 * @param {number} [angaben.regelwidrig] 4T-002538 (F9 A): Zahl der Datensätze, die
 *   eine gesetzte Pflicht-Angabe regelwidrig macht.
 * @returns {{beleg: object, text: string}}
 */
function baueDefinitionsBeleg(angaben) {
  const a = istObjekt(angaben) ? angaben : {};
  if (!Array.isArray(a.eintraege) || a.eintraege.length === 0)
    throw new Error('definitions-beleg: ein Definitions-Beleg nennt mindestens einen Eintrag.');
  const werte = werteTripel(a.entfernteWerte);
  const zusatz = aenderungsAngaben(a.aenderung);
  const datensaetze = nichtNegativ(a.datensaetze, 'datensaetze');
  const schritt = nichtNegativ(a.schritt, 'schritt');
  const schrittBis = nichtNegativ(a.schrittBis, 'schrittBis');
  const vorgaben = nichtNegativ(a.vorgaben, 'vorgaben');
  const ungueltig = nichtNegativ(a.ungueltig, 'ungueltig');
  const entfernt = nichtNegativ(a.entfernt, 'entfernt');
  const regelwidrig = nichtNegativ(a.regelwidrig, 'regelwidrig');
  if (datensaetze !== null) zusatz.push(`${ATTR_RECORDS}="${datensaetze}"`);
  if (schritt !== null) zusatz.push(`${ATTR_STEP}="${schritt}"`);
  if (schritt !== null && schrittBis !== null && schrittBis > schritt)
    zusatz.push(`${ATTR_LAST_STEP}="${schrittBis}"`);
  if (werte.length > 0) zusatz.push(`${ATTR_VALUES}="${werte.length}"`);
  if (vorgaben !== null && vorgaben > 0) zusatz.push(`${ATTR_DEFAULTS}="${vorgaben}"`);
  if (ungueltig !== null) zusatz.push(`${ATTR_INVALID}="${ungueltig}"`);
  if (entfernt !== null) zusatz.push(`${ATTR_REMOVED}="${entfernt}"`);
  if (regelwidrig !== null) zusatz.push(`${ATTR_NON_COMPLIANT}="${regelwidrig}"`);
  if (istObjekt(a.typen)) {
    if (!TYP_WORT.test(String(a.typen.alt)) || !TYP_WORT.test(String(a.typen.neu)))
      throw new Error('definitions-beleg: typen nennt keinen Spalten-Typ.');
    zusatz.push(`${ATTR_FROM_TYPE}="${a.typen.alt}"`, `${ATTR_TO_TYPE}="${a.typen.neu}"`);
  }
  const beleg = baueBeleg({
    art: ART_DEFINITION,
    zeitpunkt: a.zeitpunkt,
    vorgang: a.vorgang,
    felder: [...a.eintraege, ...werte],
    herkunft: a.herkunft,
  });
  // Die zusätzlichen Angaben reisen als ungedeuteter Rest am Marker, wie eine
  // ältere Programmfassung sie beim Lesen erhält.
  beleg.attrsRest = zusatz.length > 0 ? zusatz.join(' ') : null;
  return { beleg, text: anfuegeText(beleg) };
}

function zusatzAngaben(rest) {
  const werte = new Map();
  if (typeof rest !== 'string') return werte;
  ATTR_RE.lastIndex = 0;
  let treffer;
  while ((treffer = ATTR_RE.exec(rest)) !== null) {
    if (!werte.has(treffer[1])) werte.set(treffer[1], treffer[2]);
  }
  return werte;
}

function zahlAus(roh) {
  if (typeof roh !== 'string' || !/^\d+$/.test(roh)) return null;
  const zahl = parseInt(roh, 10);
  return Number.isSafeInteger(zahl) ? zahl : null;
}

function eintragsArt(feld) {
  if (feld.alt === null) return EINTRAG_ARTEN.hinzugefuegt;
  if (feld.neu === null) return EINTRAG_ARTEN.entfernt;
  return EINTRAG_ARTEN.geaendert;
}

/**
 * Deutet einen gelesenen Definitions-Beleg für die Liste «Änderungen der
 * Definition».
 *
 * @param {object} beleg Ein unbeschädigter Beleg der Art `definition`.
 * @returns {{zeitpunkt: string, benutzer: string|null, rechner: string|null,
 *   vorgang: string|null, datensaetze: number|null, schritt: number|null,
 *   vorgaben: number|null, ungueltig: number|null, typAlt: string|null, typNeu: string|null,
 *   entfernt: number|null, regelwidrig: number|null,
 *   aenderung: {art: string, feld: string, neuerName: string|null}|null,
 *   eintraege: Array<{name: string, art: string, angabe: boolean}>,
 *   werte: Array<{kennung: string, feld: string, wert: string|null}>}}
 */
function deuteDefinitionsBeleg(beleg) {
  const b = istObjekt(beleg) ? beleg : {};
  const felder = Array.isArray(b.felder) ? b.felder : [];
  const zusatz = zusatzAngaben(b.attrsRest);
  // Eine Zahl `values`, die mehr Werte nennt, als der Beleg Tripel trägt, ist
  // nicht auslegbar; dann gilt jedes Tripel als Eintrag der Definition.
  const anzahl = zahlAus(zusatz.get(ATTR_VALUES));
  const zahlWerte = anzahl !== null && anzahl <= felder.length ? anzahl : 0;
  const grenze = felder.length - zahlWerte;
  const art = zusatz.get(ATTR_ACTION);
  const feld = nameAusAngabe(zusatz.get(ATTR_FIELD));
  // N4: `moveField` ohne `field` ist das Umsortieren mit voller Reihenfolge.
  const aenderung =
    AENDERUNGS_ARTEN.has(art) && (feld !== null || art === 'moveField')
      ? { art, feld, neuerName: nameAusAngabe(zusatz.get(ATTR_NEW_NAME)) }
      : null;
  return {
    zeitpunkt: b.zeitpunkt || null,
    benutzer: b.benutzer || null,
    rechner: b.rechner || null,
    vorgang: b.vorgang || null,
    datensaetze: zahlAus(zusatz.get(ATTR_RECORDS)),
    schritt: zahlAus(zusatz.get(ATTR_STEP)),
    schrittBis: zahlAus(zusatz.get(ATTR_LAST_STEP)),
    vorgaben: zahlAus(zusatz.get(ATTR_DEFAULTS)),
    ungueltig: zahlAus(zusatz.get(ATTR_INVALID)),
    typAlt: zusatz.get(ATTR_FROM_TYPE) || null,
    typNeu: zusatz.get(ATTR_TO_TYPE) || null,
    entfernt: zahlAus(zusatz.get(ATTR_REMOVED)),
    regelwidrig: zahlAus(zusatz.get(ATTR_NON_COMPLIANT)),
    aenderung,
    eintraege: felder.slice(0, grenze).map((feld) => {
      const angabe = feld.name === DB_TABLE_KEY || feld.name.startsWith(ANGABE_PRAEFIX);
      return {
        name: feld.name === DB_TABLE_KEY ? feld.name : feld.name.replace(ANGABE_PRAEFIX, ''),
        art: eintragsArt(feld),
        angabe,
      };
    }),
    werte: felder.slice(grenze).map((feld) => {
      const trenner = feld.name.indexOf(' ');
      return {
        kennung: trenner < 0 ? feld.name : feld.name.slice(0, trenner),
        feld: trenner < 0 ? '' : feld.name.slice(trenner + 1),
        wert: feld.alt,
      };
    }),
  };
}

// --- Schreiben -------------------------------------------------------------------------

// Wiederholt eine Sperr-Naht, solange sie die Sperre nicht bekommt.
function mitWarten(naht, abstaende) {
  return async (...args) => {
    for (let i = 0; ; i++) {
      const ergebnis = await naht(...args);
      if (!(ergebnis && ergebnis.nichtGenommen === true) || i >= abstaende.length) return ergebnis;
      await schlafe(abstaende[i]);
    }
  };
}

/**
 * Schreibt genau einen Definitions-Beleg an die Beleg-Datei einer Tabellen-Datei.
 *
 * Unter der Sperre der Beleg-Datei wird die Vorgangs-Kennung gezogen und der
 * Beleg in einem Anfüge-Aufruf angefügt. Kein stiller Fehlschlag: Jede Lage
 * trägt einen eigenen Code.
 *
 * @param {string} tabellenPfad Pfad der Tabellen-Datei (Kopf-Datei).
 * @param {object} angaben Wie bei `baueDefinitionsBeleg`, ohne Vorgang,
 *   Zeitpunkt und Herkunft; die entstehen hier.
 * @param {object} deps
 * @param {string} deps.bereichsWurzel Wurzel des Bereichs (Zähler und Sperren).
 * @param {{mitSperren: Function, zaehlerSperreFuer: Function}} deps.sperrVerwaltung **Pflicht.**
 * @param {object} [deps.fsp] Dateizugriff (`appendFile`, dazu der des Zählers).
 * @param {Function} [deps.ersetzen] Atomarer Schreibweg des Zählers.
 * @param {() => string} [deps.jetzt] Zeitpunkt, UTC.
 * @param {() => object} [deps.herkunft] Benutzer und Rechner.
 * @param {number[]} [deps.abstaende] Wartezeiten bei belegter Sperre.
 * @returns {Promise<{ok: true, pfad: string, beleg: object, vorgang: number}
 *   |{ok: false, code: string, error: string}>}
 */
async function schreibeDefinitionsBeleg(tabellenPfad, angaben, deps) {
  const d = istObjekt(deps) ? deps : {};
  const verwaltung = d.sperrVerwaltung;
  if (
    !verwaltung ||
    typeof verwaltung.mitSperren !== 'function' ||
    typeof verwaltung.zaehlerSperreFuer !== 'function'
  )
    return fehler(BELEG_CODES.ohneSperre, 'Der Definitions-Beleg verlangt die Sperr-Verwaltung.');
  if (typeof tabellenPfad !== 'string' || tabellenPfad === '')
    return fehler(BELEG_CODES.pfad, 'Kein Pfad der Tabellen-Datei übergeben.');
  const wurzel = d.bereichsWurzel;
  if (typeof wurzel !== 'string' || wurzel === '')
    return fehler(BELEG_CODES.wurzel, 'Keine Bereichs-Wurzel übergeben.');
  const fsp = d.fsp || frischerDateizugriff;
  const jetzt = typeof d.jetzt === 'function' ? d.jetzt : () => zeitpunktAus(new Date());
  const herkunft = typeof d.herkunft === 'function' ? d.herkunft : ermittleHerkunft;
  const abstaende = Array.isArray(d.abstaende) ? d.abstaende : WARTE_ABSTAENDE_MS;
  const a = istObjekt(angaben) ? angaben : {};

  // Die Angaben werden VOR jeder Sperre geprüft: Ein unbrauchbarer Beleg zieht
  // keine Vorgangs-Kennung.
  try {
    baueDefinitionsBeleg({ ...a, vorgang: 1, zeitpunkt: jetzt() });
  } catch (err) {
    return fehler(BELEG_CODES.ungueltig, alsText(err));
  }

  const pfad = belegPfadFuer(tabellenPfad);
  const arbeit = async () => {
    const gezogen = await zieheVorgang(wurzel, {
      mitSperre: mitWarten(verwaltung.zaehlerSperreFuer(wurzel), abstaende),
      fsp,
      // Ohne eigene Naht nimmt der Zähler seinen atomaren Schreibweg.
      ersetzen: typeof d.ersetzen === 'function' ? d.ersetzen : undefined,
    });
    if (!gezogen.ok) return fehler(BELEG_CODES.vorgang, gezogen.code || 'vorgang');
    const { beleg, text } = baueDefinitionsBeleg({
      ...a,
      vorgang: gezogen.vorgang,
      zeitpunkt: jetzt(),
      herkunft: herkunftsFelder(herkunft()),
    });
    try {
      // Ein einziger Aufruf im Anfüge-Modus (E10.7), wie `schreibeBeleg`.
      await fsp.appendFile(pfad, text, 'utf8');
    } catch (err) {
      return fehler(BELEG_CODES.anfuegen, alsText(err));
    }
    return { ok: true, pfad, beleg, vorgang: gezogen.vorgang };
  };

  try {
    const gegenstaende = [{ art: ART_CHANGE_LOG, tabelle: tabellenPfad }];
    const ergebnis = await mitWarten(
      () => verwaltung.mitSperren(wurzel, gegenstaende, arbeit),
      abstaende,
    )();
    if (ergebnis && ergebnis.nichtGenommen === true)
      return fehler(BELEG_CODES.gesperrt, 'Die Sperre der Beleg-Datei war nicht zu bekommen.');
    if (!ergebnis || typeof ergebnis.ok !== 'boolean')
      return fehler(BELEG_CODES.fehler, 'Die Sperr-Verwaltung lieferte kein Ergebnis.');
    return ergebnis;
  } catch (err) {
    return fehler(BELEG_CODES.fehler, alsText(err));
  }
}

// N4 (4T-002539, Entscheidung der steuernden Sitzung vom 2026-11-06): Ist beim
// Speichern mit Schema-Schritt genau eine Änderung der sechs Arten erkannt,
// trägt der Beleg ihre Art und ihr Feld wie auf dem geführten Weg, beim Typ-Wechsel
// beide Typen und beim Setzen der Pflicht-Angabe die Zahl der Rückfrage, sofern
// bestimmt. Bei mehreren Änderungen bleibt es bei der Deutung der Einträge.
function einzelneTextAenderung(alterText, neuerText, regelwidrig) {
  const erkennung = erkenneTextAenderungen(alterText, neuerText);
  const liste = erkennung ? erkennung.aenderungen : [];
  if (liste.length !== 1) return {};
  const { art, angaben: a } = liste[0];
  if (art === 'moveField') return { aenderung: { art } };
  if (art === 'renameField') return { aenderung: { art, feld: a.feld, neuerName: a.neu } };
  const feld = art === 'addField' ? a.feld.name : a.feld;
  const mehr = {};
  // Ein im Text frei geschriebener Typ, der kein Typ-Wort ist, ließe den Beleg abweisen.
  if (art === 'changeType' && TYP_WORT.test(a.alt) && TYP_WORT.test(a.neu))
    mehr.typen = { alt: a.alt, neu: a.neu };
  if (art === 'setRequired' && typeof regelwidrig === 'number') mehr.regelwidrig = regelwidrig;
  return { aenderung: { art, feld }, ...mehr };
}

/**
 * Baut den Beleg-Schritt des Speicherns im Editor (F2 A, Weg a).
 *
 * Gerufen **nach** dem erfolgreichen Schreiben der Datei, mit dem
 * gespeicherten Stand davor und dem geschriebenen Stand. Meldet die Lage und
 * wirft nie: Ein Fehler beim Belegen wird protokolliert und ändert den Ausgang
 * des Speicherns nicht, weil das Speichern der Wille des Anwenders ist.
 *
 * @param {object} deps
 * @param {(pfad: string, bereichsWurzel: string|null) => {status: string,
 *   meta: object|null}} deps.tabellenSicht Sicht ohne Puffer; liefert die
 *   Wurzel in `meta.wurzel`.
 * @param {object} deps.sperrVerwaltung Die Sperr-Verwaltung des Prozesses.
 * @param {() => boolean} deps.erweiterungAktiv Schalter der Erweiterung «Datenbank».
 * @param {object} [deps.fsp]
 * @param {() => string} [deps.jetzt]
 * @param {() => object} [deps.herkunft]
 * @param {number[]} [deps.abstaende]
 * @returns {(auftrag: {pfad: string, bereichsWurzel?: string|null,
 *   alterText: string|null, neuerText: string, schritte?: number[],
 *   regelwidrig?: number|null}) => Promise<{lage: string,
 *   code?: string, vorgang?: number}>}
 */
function erzeugeDefinitionsBelegBeimSpeichern(deps) {
  const d = istObjekt(deps) ? deps : {};
  if (typeof d.tabellenSicht !== 'function')
    throw new TypeError('erzeugeDefinitionsBelegBeimSpeichern: tabellenSicht ist Pflicht');
  return async function belegeBeimSpeichern({
    pfad,
    bereichsWurzel = null,
    alterText,
    neuerText,
    schritte,
    regelwidrig,
  }) {
    try {
      // Fail-closed: Ohne Schalter gilt die Erweiterung als aus.
      if (typeof d.erweiterungAktiv !== 'function' || d.erweiterungAktiv() !== true)
        return { lage: 'ausgeschaltet' };
      const v = vergleicheDefinition(alterText, neuerText);
      if (!v.tabelle) return { lage: 'keineDefinition' };
      if (!v.tabelleGeaendert) return { lage: 'unveraendert' };
      const eintraege = definitionsEintraege(alterText, neuerText);
      if (eintraege.length === 0) return { lage: 'unveraendert' };
      const sicht = d.tabellenSicht(pfad, bereichsWurzel) || {};
      const wurzel =
        sicht.meta && typeof sicht.meta.wurzel === 'string' ? sicht.meta.wurzel : bereichsWurzel;
      // 4T-002539 (S7, E-E): die Nummern der eingetragenen Schema-Schritte.
      const nummern = Array.isArray(schritte) ? schritte : [];
      const ergebnis = await schreibeDefinitionsBeleg(
        pfad,
        nummern.length > 0
          ? {
              eintraege,
              schritt: nummern[0],
              schrittBis: nummern[nummern.length - 1],
              ...einzelneTextAenderung(alterText, neuerText, regelwidrig),
            }
          : { eintraege },
        { ...d, bereichsWurzel: wurzel },
      );
      if (!ergebnis.ok) {
        console.warn('Definitions-Beleg beim Speichern nicht geschrieben:', pfad, ergebnis.code);
        return { lage: 'fehlgeschlagen', code: ergebnis.code };
      }
      return { lage: 'geschrieben', vorgang: ergebnis.vorgang };
    } catch (err) {
      console.warn('Definitions-Beleg beim Speichern fehlgeschlagen:', pfad, err);
      return { lage: 'fehlgeschlagen', code: BELEG_CODES.fehler };
    }
  };
}

module.exports = {
  ATTR_RECORDS,
  ATTR_STEP,
  ATTR_LAST_STEP,
  ATTR_VALUES,
  ATTR_DEFAULTS,
  ANGABE_PRAEFIX,
  EINTRAG_ARTEN,
  BELEG_CODES,
  definitionsEintraege,
  baueDefinitionsBeleg,
  deuteDefinitionsBeleg,
  schreibeDefinitionsBeleg,
  erzeugeDefinitionsBelegBeimSpeichern,
};
