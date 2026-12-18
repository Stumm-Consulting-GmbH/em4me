// 4T-002772 (Epic 3E-000269, Entwurf E5): der Leser der Merk-Datei des
// gelieferten Stands, `Area_Package.mdda` in der Bereichs-Wurzel.
//
// Zuständigkeit in einem Satz: die Merk-Datei fehlertolerant lesen und daraus
// die Angaben bilden, die die Übersicht der Datenbank nennt. Fehlt sie, gibt
// es keine Herkunft aus einem Paket; ist sie unlesbar oder in einer unbekannten
// Fassung, sagt das Ergebnis es, und die Übersicht nennt einen Hinweis statt
// einer erfundenen Angabe.
//
// **Zwei Fassungen** (4T-002773, E3): Fassung 1 trägt keine Feld-Zuordnung,
// Fassung 2 trägt sie je Tabelle. Die Übersicht liest beide gleich; die
// Zuordnung liefert `leseMerkStand` nur aus einer Fassung 2, deren Zuordnung
// in sich stimmig ist, sonst `zuordnung: null` mit dem Grund. Die Aktualisierung
// weist dann ab, statt eine Zuordnung zu erfinden.
//
// **Fassung 3** (4T-002774, E7) trägt dieselbe Zuordnung und dazu `roles` und
// `defaultRole` des gelieferten Steckbriefs. `rollen` liefert `leseMerkStand`
// nur aus ihr, sonst null; die Aktualisierung vergleicht dann ohne Basis.
//
// Geschrieben wird die Datei beim Einlesen (`paket-einlesen-herkunft.js`) und
// bei der Aktualisierung, deren neuen Text `neueMerkDatei` bildet (4T-002929,
// E7: umgezogen aus `paket-aktualisieren.js`); dieses Modul schreibt nie.
// Kein Electron.
'use strict';

const fsPromises = require('node:fs/promises');
const path = require('node:path');

const { DB_DATABASE_KEY } = require('../../shared/database/behaelter.js');
const {
  MERK_DATEI_NAME,
  MERK_SCHEMA_VERSION,
  ZEILEN_ZUSTAENDE,
  FELD_ASPEKTE,
  ABGELEHNT_ASPEKTE,
  rollenFuerMerk,
  ohneEndung,
} = require('./paket-einlesen-herkunft.js');
const { kopie } = require('./paket-aktualisieren-felder.js');

/** Die Fassungen der Merk-Datei, die dieser Leser kennt. */
const MERK_FASSUNGEN = Object.freeze([1, 2, 3]);

/** 4T-002773 (E3): die Gründe, aus denen keine Zuordnung vorliegt. */
const ZUORDNUNG_GRUENDE = Object.freeze({
  fassung1: 'fassung1',
  fehlerhaft: 'fehlerhaft',
});

/** Die Zustände der Merk-Datei. */
const MERK_ZUSTAENDE = Object.freeze({
  fehlt: 'fehlt',
  gelesen: 'gelesen',
  unlesbar: 'unlesbar',
});

function istObjekt(wert) {
  return wert !== null && typeof wert === 'object' && !Array.isArray(wert);
}

function istText(wert) {
  return typeof wert === 'string' && wert !== '';
}

// Die Angaben der Übersicht aus dem gelesenen Inhalt, sonst null.
function angabenAus(roh) {
  if (!istObjekt(roh) || !MERK_FASSUNGEN.includes(roh.schemaVersion)) return null;
  const p = roh.package;
  if (!istObjekt(p) || !istText(p.id) || !istText(p.name)) return null;
  if (!Number.isSafeInteger(p.revision) || p.revision < 1) return null;
  if (!istText(roh.importedAt)) return null;
  return {
    name: p.name,
    version: istText(p.version) ? p.version : null,
    revision: p.revision,
    importedAt: roh.importedAt,
  };
}

function ganzeZahl(wert, ab) {
  return Number.isSafeInteger(wert) && wert >= ab;
}

// Eine Liste von Aspekten ohne Doppel aus dem Katalog.
function aspektListe(wert, katalog) {
  return (
    Array.isArray(wert) &&
    wert.every((a) => katalog.includes(a)) &&
    new Set(wert).size === wert.length
  );
}

// Eine Zeile der Zuordnung: `local` steht genau bei `linked` und
// `changedWithoutStep` als Name, bei den beiden anderen Zuständen null.
function zeileGueltig(z) {
  if (!istObjekt(z) || !ganzeZahl(z.row, 1) || !istText(z.package)) return false;
  if (!Object.values(ZEILEN_ZUSTAENDE).includes(z.state)) return false;
  const ohneFeld = [ZEILEN_ZUSTAENDE.deletedByRecipient, ZEILEN_ZUSTAENDE.notArrived];
  if (ohneFeld.includes(z.state) ? z.local !== null : !istText(z.local)) return false;
  return aspektListe(z.touched, FELD_ASPEKTE);
}

// Ein Eintrag nicht übernommener Änderungen: `row` einer Zeile, bei der
// Reihenfolge null; die Nummer des Schritts, der ihn zuletzt brachte.
function abgelehntGueltig(d, zeilen) {
  if (!istObjekt(d) || !ABGELEHNT_ASPEKTE.includes(d.aspect) || !istText(d.kind)) return false;
  if (!ganzeZahl(d.step, 1)) return false;
  return d.aspect === 'order' ? d.row === null : zeilen.has(d.row);
}

// Die Zuordnung einer Tabelle der Fassung 2, sonst null.
function tabelleGueltig(tab) {
  if (!istObjekt(tab) || !['table', 'cards'].includes(tab.storage)) return null;
  if (tab.definition !== null && !istObjekt(tab.definition)) return null;
  if (!ganzeZahl(tab.localStep, 0) || typeof tab.orderTouched !== 'boolean') return null;
  if (!Array.isArray(tab.fields) || !tab.fields.every(zeileGueltig)) return null;
  const zeilen = new Set(tab.fields.map((z) => z.row));
  if (zeilen.size !== tab.fields.length) return null;
  if (!Array.isArray(tab.declined) || !tab.declined.every((d) => abgelehntGueltig(d, zeilen)))
    return null;
  const schluessel = tab.declined.map((d) => `${d.row}|${d.aspect}`);
  if (new Set(schluessel).size !== schluessel.length) return null;
  return JSON.parse(JSON.stringify(tab));
}

/**
 * 4T-002773 (E3): Die Feld-Zuordnung aus dem gelesenen Inhalt.
 *
 * @param {object} roh Der ausgelegte Inhalt der Merk-Datei.
 * @returns {{zuordnung: object|null, grund?: string}} `zuordnung` je Tabelle
 *   unter ihrem Namen; null mit dem Grund aus `ZUORDNUNG_GRUENDE`.
 */
function zuordnungAus(roh) {
  if (roh.schemaVersion === 1) return { zuordnung: null, grund: ZUORDNUNG_GRUENDE.fassung1 };
  if (!istObjekt(roh.tables)) return { zuordnung: null, grund: ZUORDNUNG_GRUENDE.fehlerhaft };
  const zuordnung = {};
  for (const [name, tab] of Object.entries(roh.tables)) {
    const gelesen = tabelleGueltig(tab);
    if (gelesen === null) return { zuordnung: null, grund: ZUORDNUNG_GRUENDE.fehlerhaft };
    zuordnung[name] = gelesen;
  }
  return { zuordnung };
}

/**
 * 4T-002774 (E7): Die Rollen des zuletzt gelieferten Steckbriefs, die Basis des
 * Rollen-Vergleichs. Null vor Fassung 3 und bei einer Angabe `roles`, die kein
 * Objekt ist; dann vergleicht die Aktualisierung ohne Basis und meldet jede
 * Abweichung mit Wahl, statt still zu überschreiben.
 *
 * @param {object} roh Der ausgelegte Inhalt der Merk-Datei.
 * @returns {{roles?: object, defaultRole?: *}|null}
 */
function rollenAus(roh) {
  if (roh.schemaVersion < 3) return null;
  if (roh.roles !== undefined && !istObjekt(roh.roles)) return null;
  const rollen = {};
  if (roh.roles !== undefined) rollen.roles = JSON.parse(JSON.stringify(roh.roles));
  if (roh.defaultRole !== undefined) rollen.defaultRole = roh.defaultRole;
  return rollen;
}

/**
 * 4T-002773 (E3, E9): Die Merk-Datei samt ihrem gelesenen Text für die
 * Aktualisierung: die Angaben des Pakets, die Fassung, der ganze Inhalt und die
 * Feld-Zuordnung je Tabelle. Der Text dient der Prüfung des gelesenen Stands.
 *
 * @param {string} wurzel Die Bereichs-Wurzel.
 * @param {{fsp?: object}} [deps] Dateizugriff mit `readFile`.
 * @returns {Promise<{zustand: string, text?: string, fassung?: number,
 *   inhalt?: object, paket?: object, zuordnung?: object|null, grund?: string,
 *   rollen?: object|null}>} `rollen` seit Fassung 3 (4T-002774, E7).
 */
async function leseMerkStand(wurzel, deps) {
  const fsp = (deps && deps.fsp) || fsPromises;
  let text;
  try {
    text = String(await fsp.readFile(path.join(path.resolve(wurzel), MERK_DATEI_NAME), 'utf8'));
  } catch (err) {
    if (err && err.code === 'ENOENT') return { zustand: MERK_ZUSTAENDE.fehlt };
    return { zustand: MERK_ZUSTAENDE.unlesbar };
  }
  let roh;
  try {
    roh = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { zustand: MERK_ZUSTAENDE.unlesbar, text };
  }
  const paket = angabenAus(roh);
  if (paket === null) return { zustand: MERK_ZUSTAENDE.unlesbar, text };
  return {
    zustand: MERK_ZUSTAENDE.gelesen,
    text,
    fassung: roh.schemaVersion,
    inhalt: roh,
    paket,
    ...zuordnungAus(roh),
    rollen: rollenAus(roh),
  };
}

/**
 * Liest die Merk-Datei eines Bereichs.
 *
 * @param {string} wurzel Die Bereichs-Wurzel.
 * @param {{fsp?: object}} [deps] Dateizugriff mit `readFile`.
 * @returns {Promise<{zustand: string, paket: {name: string, version: string|null,
 *   revision: number, importedAt: string}|null}>} `paket` nur im Zustand
 *   `gelesen`.
 */
async function leseMerkDatei(wurzel, deps) {
  const stand = await leseMerkStand(wurzel, deps);
  return { zustand: stand.zustand, paket: stand.paket || null };
}

/**
 * Die Angabe des Kanals der Übersicht (E7): das eingelesene Paket oder null,
 * bei unlesbarer Merk-Datei dazu `paketUnlesbar`, damit die Übersicht einen
 * Hinweis nennt statt zu schweigen.
 *
 * @param {string|null} wurzel Die Bereichs-Wurzel.
 * @param {{fsp?: object}} [deps]
 * @returns {Promise<{paket: object|null, paketUnlesbar?: true}>}
 */
async function paketDerUebersicht(wurzel, deps) {
  if (typeof wurzel !== 'string' || wurzel === '') return { paket: null };
  const gelesen = await leseMerkDatei(wurzel, deps);
  if (gelesen.zustand === MERK_ZUSTAENDE.unlesbar) return { paket: null, paketUnlesbar: true };
  return { paket: gelesen.paket };
}

/**
 * Der Pfad einer Tabelle beim Empfänger: die Angabe `path` ihres Eintrags. Fehlt
 * sie, die eine Markdown-Datei der Datei-Liste mit dem Namen der Tabelle; sonst
 * null. Die Datei-Liste allein trägt nicht: Sie ist die der letzten Lieferung und
 * nennt eine entfernte Tabelle nicht mehr, eine verschobene an ihrem neuen Ort
 * und eine Maske gleichen Namens ebenso (Befund des Zweitblicks, 3E-000269).
 *
 * @param {object} inhalt Der Inhalt der Merk-Datei.
 * @param {string} name Der Name der Tabelle.
 * @returns {string|null}
 */
function pfadDerTabelle(inhalt, name) {
  const passt = (p) => typeof p === 'string' && /\.md$/i.test(p) && ohneEndung(p) === name;
  const eintrag = istObjekt(inhalt.tables) ? inhalt.tables[name] : null;
  if (istObjekt(eintrag) && passt(eintrag.path)) return eintrag.path;
  const liste = Array.isArray(inhalt.files) ? inhalt.files : [];
  const treffer = liste.map((f) => (istObjekt(f) ? f.path : null)).filter(passt);
  return treffer.length === 1 ? treffer[0] : null;
}

// Der neue Text der Merk-Datei (E3): Angaben und Dateien der neuen Fassung, je
// eingeordneter Tabelle der neu gelieferte Behälter und die fortgeschriebene
// Zuordnung; die Ablage-Form bleibt die gesehene. Übrige Tabellen bleiben, wie
// sie stehen; `mehr` aus der Naht `anteile` ersetzt (null entfernt) einen Eintrag.
// `rollen` aus dem gelieferten Steckbrief, null ohne Vergleich: dann bleiben die
// gesehenen (4T-002774, E7).
function neueMerkDatei(gesehen, lieferung, lage, mehr, rollen, { zeitpunkt, vorgang }) {
  const tables = kopie(gesehen.inhalt.tables);
  // Jede Tabelle behält ihren Ort beim Empfänger, auch eine entfernte.
  for (const name of Object.keys(tables)) {
    const pfad = pfadDerTabelle(gesehen.inhalt, name);
    if (pfad !== null) tables[name].path = pfad;
  }
  for (const [name, t] of Object.entries(lage.tabellen))
    tables[name] = {
      storage: tables[name].storage,
      path: tables[name].path,
      definition: kopie(lieferung.tabellen[name].behaelter),
      ...kopie(t.zuordnung),
    };
  for (const [name, eintrag] of Object.entries(mehr)) {
    if (eintrag === null) delete tables[name];
    else tables[name] = kopie(eintrag);
  }
  const p = lieferung.beschreibung;
  const merk = {
    schemaVersion: MERK_SCHEMA_VERSION,
    package: {
      id: p.id,
      revision: p.revision,
      name: p.name,
      version: p.version,
      created: p.created,
      program: p.program === undefined ? undefined : kopie(p.program),
    },
    importedAt: zeitpunkt,
    transaction: String(vorgang),
    files: p.files.map((f) => ({ path: f.path, sha256: f.sha256 })),
    tables,
    ...(rollen === null ? rollenFuerMerk({ [DB_DATABASE_KEY]: gesehen.inhalt }) : rollen),
  };
  return `${JSON.stringify(merk, null, 2)}\n`;
}

module.exports = {
  MERK_ZUSTAENDE,
  MERK_FASSUNGEN,
  ZUORDNUNG_GRUENDE,
  leseMerkDatei,
  leseMerkStand,
  zuordnungAus,
  paketDerUebersicht,
  neueMerkDatei,
  pfadDerTabelle,
};
