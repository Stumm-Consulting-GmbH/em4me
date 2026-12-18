// 4T-002772 (Epic 3E-000269, Entwurf E5 und E6): Anker-Belege und Merk-Datei
// beim Einlesen eines Pakets.
//
// Zuständigkeit in einem Satz: zu einem Plan des Einlesens die Dateien
// bestimmen, die die Herkunft festhalten, und ihren Inhalt bilden, sobald die
// Vorgangs-Kennung des Einlesens feststeht. Das sind die Beleg-Dateien mit je
// einem Anker-Beleg je geliefertem Datensatz und die Merk-Datei des gelieferten
// Stands, `Area_Package.mdda` in der Bereichs-Wurzel.
//
// **Zwei Zeitpunkte.** Zur Zeit des Plans stehen Pfade und Kennungen fest, und
// die Vorschau nennt die Dateien. Vorgangs-Kennung, Zeitpunkt und Identität
// des Empfängers kennt erst das Anwenden; `vervollstaendige` setzt den Inhalt
// dann ein, bevor die Marke die Prüfsummen festhält. So legt der erste Schritt
// die Dateien in seiner Klammer an, und der Rückweg legt sie mit den übrigen in
// den Papierkorb.
//
// **Stellung des Ankers** (E6): hinter den mitgebrachten Belegen und vor dem
// Anlege-Beleg, den der zweite Schritt anfügt. In der Tabellen-Form liegen die
// Belege in der Beleg-Datei der Tabellen-Datei, in der Kartei-Form in der
// Beleg-Datei jeder Karteikarte.
//
// **Feld-Zuordnung** (4T-002773, E3, Fassung 2 der Merk-Datei): Je Tabelle
// stehen dazu ihr Ort beim Empfänger (`path`), der allen späteren Lieferungen
// vorgeht, der Schema-Stand des Empfängers am Ende des Einlesens
// (`localStep`), je geliefertem Feld eine Zeile der Zuordnung (`fields`), ob der
// Empfänger die Reihenfolge selbst geändert hat (`orderTouched`), und die nicht
// übernommenen Änderungen (`declined`). Das Einlesen legt je Feld eine Zeile im
// Zustand `linked` mit demselben Namen auf beiden Seiten an; jede Aktualisierung
// schreibt die Zuordnung fort.
//
// Liest nur über die mitgegebene Naht, schreibt nie. Kein Electron.
'use strict';

const path = require('node:path');

const { ART_ANCHOR, baueBeleg, anfuegeText } = require('../../shared/database/change-record.js');
const { DB_TABLE_KEY, DB_DATABASE_KEY } = require('../../shared/database/behaelter.js');
const { DB_FIELDS_KEY } = require('../../shared/database/table-definition.js');
const { DB_SCHEMA_STEPS_KEY } = require('../../shared/database/schema-schritte.js');
const { belegPfadFuer } = require('./change-log.js');

/** Name der Merk-Datei in der Bereichs-Wurzel (E5). */
const MERK_DATEI_NAME = 'Area_Package.mdda';

/**
 * Fassung des Formats der Merk-Datei; seit 4T-002773 (E3) mit Feld-Zuordnung,
 * seit 4T-002774 (E7) Fassung 3 mit den Rollen des gelieferten Steckbriefs.
 */
const MERK_SCHEMA_VERSION = 3;

/** 4T-002773 (E3): die Zustände einer Zeile der Feld-Zuordnung. */
const ZEILEN_ZUSTAENDE = Object.freeze({
  linked: 'linked',
  deletedByRecipient: 'deletedByRecipient',
  notArrived: 'notArrived',
  changedWithoutStep: 'changedWithoutStep',
});

/** 4T-002773 (E3, E8): die Aspekte, die der Empfänger an einem Feld ändern kann. */
const FELD_ASPEKTE = Object.freeze(['name', 'type', 'required']);

/** 4T-002773 (E8): die Aspekte einer nicht übernommenen Änderung. */
const ABGELEHNT_ASPEKTE = Object.freeze([...FELD_ASPEKTE, 'order', 'exists']);

function kopie(wert) {
  return wert === undefined ? null : JSON.parse(JSON.stringify(wert));
}

/**
 * 4T-002774 (E7): Die Rollen eines gelieferten Steckbriefs für die Merk-Datei
 * der Fassung 3: `roles` und `defaultRole`, wie das Paket sie trägt, nie
 * `users`.
 *
 * @param {object|null|undefined} daten Die Kopf-Angaben des Steckbriefs.
 * @returns {{roles?: *, defaultRole?: *}}
 */
function rollenFuerMerk(daten) {
  const b = daten && typeof daten === 'object' ? daten[DB_DATABASE_KEY] : null;
  if (!b || typeof b !== 'object' || Array.isArray(b)) return {};
  const mehr = {};
  if (b.roles !== undefined) mehr.roles = kopie(b.roles);
  if (b.defaultRole !== undefined) mehr.defaultRole = kopie(b.defaultRole);
  return mehr;
}

function ohneEndung(pfad) {
  const name = String(pfad).split('/').pop();
  const punkt = name.lastIndexOf('.');
  return punkt > 0 ? name.slice(0, punkt) : name;
}

/**
 * Die Beleg-Dateien, die Anker-Belege bekommen, je mit den Kennungen ihrer
 * Datensätze in der Reihenfolge des Pakets. Ein Datensatz ohne mitgebrachte
 * Kennung bekommt keinen Anker, weil seine Kennung erst der zweite Schritt
 * vergibt.
 *
 * @param {Array<object>} tabellen Die Tabellen des Plans.
 * @param {Array<{anweisungen: object[]}>} datensaetze Je Tabelle die Anweisungen.
 * @returns {Array<{pfad: string, kennungen: string[]}>}
 */
function ankerZiele(tabellen, datensaetze) {
  const ziele = [];
  tabellen.forEach((t, i) => {
    if (t.kartei) {
      for (const k of t.karten)
        if (k.kennung) ziele.push({ pfad: belegPfadFuer(k.eintrag.pfad), kennungen: [k.kennung] });
      return;
    }
    const kennungen = datensaetze[i].anweisungen.map((a) => a.id).filter(Boolean);
    if (kennungen.length > 0) ziele.push({ pfad: belegPfadFuer(t.kopf.pfad), kennungen });
  });
  return ziele;
}

/**
 * Der Inhalt der Merk-Datei ohne die Angaben des Anwendens (E5): das Paket,
 * jede gelieferte Datei mit der Prüfsumme der gelieferten Bytes und je Tabelle
 * der Behälter `db-table`, wie ihn das Paket lieferte, vor dem Setzen der
 * Herkunft.
 *
 * @param {object} beschreibung Die Beschreibungs-Datei des Pakets.
 * @param {Array<object>} tabellen Die Tabellen des Plans.
 * @returns {object}
 */
function merkVorlage(beschreibung, tabellen, steckbrief) {
  const tables = {};
  for (const t of tabellen) tables[ohneEndung(t.kopf.pfad)] = merkEintragDer(t);
  return {
    package: {
      id: beschreibung.id,
      revision: beschreibung.revision,
      name: beschreibung.name,
      version: beschreibung.version,
      created: beschreibung.created,
      program: kopie(beschreibung.program),
    },
    files: beschreibung.files.map((f) => ({ path: f.path, sha256: f.sha256 })),
    tables,
    ...rollenFuerMerk(steckbrief),
  };
}

/**
 * 4T-002929 (E2): Der Eintrag einer Tabelle in der Merk-Datei, wie das Einlesen
 * ihn anlegt; die Aktualisierung legt eine neue Tabelle mit demselben an.
 *
 * @param {object} t Eine Tabelle des Plans (`kopf`, `kartei`).
 * @returns {object}
 */
function merkEintragDer(t) {
  const definition = kopie(t.kopf.daten_kopf ? t.kopf.daten_kopf[DB_TABLE_KEY] : null);
  return {
    storage: t.kartei ? 'cards' : 'table',
    path: t.kopf.pfad,
    definition,
    ...zuordnungBeimEinlesen(definition),
  };
}

/**
 * 4T-002773 (E3): Die Feld-Zuordnung einer gelieferten Tabelle beim Einlesen.
 * `localStep` ist die Länge der gelieferten Schritt-Liste, weil das Einlesen
 * jeden gelieferten Schritt unverändert übernimmt; je Feld mit Namen eine Zeile
 * `linked` mit eigener, fortlaufender `row` ab 1.
 *
 * @param {object|null} definition Der gelieferte Behälter `db-table`.
 * @returns {{localStep: number, fields: object[], orderTouched: boolean,
 *   declined: object[]}}
 */
function zuordnungBeimEinlesen(definition) {
  const behaelter = definition && typeof definition === 'object' ? definition : {};
  const schritte = behaelter[DB_SCHEMA_STEPS_KEY];
  const felder = Array.isArray(behaelter[DB_FIELDS_KEY]) ? behaelter[DB_FIELDS_KEY] : [];
  const namen = felder
    .map((f) => (f && typeof f === 'object' ? f.name : null))
    .filter((n) => typeof n === 'string' && n.trim() !== '');
  return {
    localStep: Array.isArray(schritte) ? schritte.length : 0,
    fields: namen.map((name, i) => ({
      row: i + 1,
      package: name,
      local: name,
      state: ZEILEN_ZUSTAENDE.linked,
      touched: [],
    })),
    orderTouched: false,
    declined: [],
  };
}

/**
 * Ergänzt die Dateien des ersten Schritts um Anker-Belege und Merk-Datei. Eine
 * mitgebrachte Beleg-Datei behält ihren Eintrag und bekommt die Anker dazu; eine
 * neue Beleg-Datei und die Merk-Datei kommen als neue Einträge hinzu, ihr
 * Inhalt folgt mit `vervollstaendige`. Dazu sagt das Ergebnis, ob im Ziel
 * schon eine der neuen Dateien liegt: Überschrieben wird nie.
 *
 * @param {Array<object>} dateien Die Dateien des ersten Schritts, wird ergänzt.
 * @param {{tabellen: object[], datensaetze: object[], beschreibung: object,
 *   steckbrief?: object, fsp: object, wurzel: string, arten: {beleg: string,
 *   merk: string}}} p `steckbrief` die Kopf-Angaben des gelieferten Steckbriefs.
 * @returns {Promise<{merk: boolean, belege: Array<{pfad: string, vorhanden:
 *   string[]}>}>} `merk`: Die Merk-Datei liegt schon da. `belege`: die schon
 *   vorhandenen neuen Beleg-Dateien, in der Form der Namens-Gleichheit.
 */
async function ergaenzeDateien(
  dateien,
  { tabellen, datensaetze, beschreibung, steckbrief, fsp, wurzel, arten },
) {
  const neu = [];
  for (const ziel of ankerZiele(tabellen, datensaetze)) {
    const vorhanden = dateien.find((d) => d.pfad === ziel.pfad);
    if (vorhanden) {
      vorhanden.anker = ziel.kennungen;
      continue;
    }
    dateien.push({ pfad: ziel.pfad, art: arten.beleg, inhalt: null, anker: ziel.kennungen });
    neu.push(ziel.pfad);
  }
  dateien.push({
    pfad: MERK_DATEI_NAME,
    art: arten.merk,
    inhalt: null,
    merk: merkVorlage(beschreibung, tabellen, steckbrief),
  });
  const merk = (await vorhandeneZiele(fsp, wurzel, [MERK_DATEI_NAME])).length > 0;
  const belege = (await vorhandeneZiele(fsp, wurzel, neu)).map((pfad) => ({
    pfad,
    vorhanden: [pfad],
  }));
  return { merk, belege };
}

/**
 * Ob im Ziel schon eine der neu hinzukommenden Dateien liegt.
 *
 * @param {object} fsp Dateizugriff mit `lstat`.
 * @param {string} wurzel
 * @param {string[]} pfade Relative Pfade mit Schrägstrich.
 * @returns {Promise<string[]>} Die vorhandenen.
 */
async function vorhandeneZiele(fsp, wurzel, pfade) {
  const da = [];
  for (const pfad of pfade) {
    try {
      await fsp.lstat(path.join(path.resolve(wurzel), ...pfad.split('/')));
      da.push(pfad);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') da.push(pfad);
    }
  }
  return da;
}

/**
 * Setzt den Inhalt der Anker-Belege und der Merk-Datei ein, sobald Vorgangs-
 * Kennung, Zeitpunkt und Identität des Empfängers feststehen. Wirft, wenn ein
 * Anker nicht baubar ist; der Aufrufer weist dann ab, bevor etwas geschrieben
 * ist.
 *
 * @param {Array<object>} dateien Die Dateien des Plans.
 * @param {{paket: {kennung: string, stand: number}, vorgang: number|string,
 *   zeitpunkt: string, herkunft: object}} angaben `herkunft` sind die
 *   Herkunfts-Felder des Empfängers (`benutzer`, `rechner`).
 * @returns {Array<object>} Die Dateien mit fertigem Inhalt, eine neue Liste.
 */
function vervollstaendige(dateien, { paket, vorgang, zeitpunkt, herkunft }) {
  return dateien.map((d) => {
    if (Array.isArray(d.anker)) {
      const basis = d.inhalt === null ? '' : Buffer.from(d.inhalt).toString('utf8');
      const anker = d.anker.map((id) =>
        anfuegeText(
          baueBeleg({
            art: ART_ANCHOR,
            id,
            zeitpunkt,
            vorgang,
            felder: [],
            anker: { paket: paket.kennung, stand: paket.stand },
            herkunft,
          }),
        ),
      );
      return { pfad: d.pfad, art: d.art, inhalt: basis + anker.join('') };
    }
    if (d.merk) {
      const merk = {
        schemaVersion: MERK_SCHEMA_VERSION,
        package: d.merk.package,
        importedAt: zeitpunkt,
        transaction: String(vorgang),
        files: d.merk.files,
        tables: d.merk.tables,
        roles: d.merk.roles,
        defaultRole: d.merk.defaultRole,
      };
      return { pfad: d.pfad, art: d.art, inhalt: `${JSON.stringify(merk, null, 2)}\n` };
    }
    return d;
  });
}

module.exports = {
  MERK_DATEI_NAME,
  MERK_SCHEMA_VERSION,
  ZEILEN_ZUSTAENDE,
  FELD_ASPEKTE,
  ABGELEHNT_ASPEKTE,
  // 4T-002773 (Etappe 4): der Name einer Tabelle in der Merk-Datei aus ihrem Pfad.
  ohneEndung,
  ankerZiele,
  merkVorlage,
  merkEintragDer,
  rollenFuerMerk,
  zuordnungBeimEinlesen,
  ergaenzeDateien,
  vorhandeneZiele,
  vervollstaendige,
};
