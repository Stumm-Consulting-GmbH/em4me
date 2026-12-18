// 4T-002774 (Epic 3E-000269, Entwurf E6, E9): Masken und Abfrage-Dateien in der
// Aktualisierung eines eingelesenen Pakets.
//
// Zuständigkeit in einem Satz: je gelieferter Masken- und Abfrage-Datei und je
// solcher Datei der gesehenen Merk-Datei den Ausgang der Tafel E6 bestimmen, die
// Dateien des Auftrags samt Kopien planen und die Standard-Maske einer Tabelle
// festschreiben, wenn eine Kopie sie sonst still ablöste.
//
// **Lieferung.** `dateien: [{pfad, text}]`, der Pfad relativ zur Wurzel mit `/`,
// jede Datei in `beschreibung.files` mit der Prüfsumme ihres Textes und mit der
// Marke `db-form` oder `db-query`. Die Prüfsumme wird zusätzlich zur Form
// verlangt, damit die Merk-Datei, die die Prüfsummen der Beschreibung trägt, zu
// dem passt, was geschrieben wird.
//
// **Ausgänge** (E6): `replaced` (beim Empfänger byte-gleich der Merk-Datei),
// `same` (beim Empfänger schon die neue Fassung), `choice` (beim Empfänger
// anders, Wahl nach Punkt 66), `created` (nur in der Lieferung, Pfad frei),
// `copyBeside` (nur in der Lieferung, am Pfad eine Datei des Empfängers),
// `missing` (in der Merk-Datei, beim Empfänger nicht mehr da, nicht wieder
// angelegt) und `removedByCreator` (in der Merk-Datei, nicht geliefert, bleibt als
// eigene des Empfängers). Eine Datei der Merk-Datei, die nicht geliefert ist und
// beim Empfänger keine Masken- oder Abfrage-Marke trägt, ist hier nicht gemeint.
//
// **Kopie** über `kopierNameKandidat` im selben Ordner, mit der ersten Nummer, die
// weder auf der Platte noch unter den neuen Dateien des Plans belegt ist. Die
// Ordner neuer Dateien legt die Aktualisierung vor dem Auftrag an; nach einem
// gescheiterten Auftrag entfernt sie die selbst angelegten, leer gebliebenen.
//
// **Standard-Maske** (Antwort der Steuerung vom 2026-11-26, Option A): Entsteht
// die Kopie einer Maske einer Tabelle ohne Angabe `form`, schreibt die
// Aktualisierung `form` auf die Maske, die ohne die Kopien gölte: die erste nach
// Pfad unter den Masken der Tabelle beim Empfänger und den an ihrem eigenen Pfad
// angelegten. Das ist eine Änderung der Definition mit eigenem Beleg und
// erscheint im Ergebnis mit Tabelle, Maske und Grund.
'use strict';

const path = require('node:path');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_TABLE_KEY, datenbankMarken } = require('../../shared/database/behaelter.js');
const { parseFormDefinition } = require('../../shared/database/table-definition.js');
const { ART_MARKDOWN, paketArtVon } = require('../../shared/database/paket-positivliste.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { pruefePfad } = require('../../shared/paket/paket-inhalt.js');
const { kopierNameKandidat } = require('../area/area-path.js');
const {
  createDatabaseCatalogCache,
  kopfZuAngabe,
  maskenZuordnung,
  markierteDateien,
} = require('./table-catalog.js');
const { sha256, absolut, pruefeOrdner } = require('./paket-einlesen-plan.js');
const { schreibeTabellenAngaben } = require('./paket-aktualisieren-angaben-text.js');

/** Die Ausgänge je Datei (E6). */
const DATEI_AUSGAENGE = Object.freeze({
  ersetzt: 'replaced',
  gleich: 'same',
  wahl: 'choice',
  angelegt: 'created',
  kopieDaneben: 'copyBeside',
  fehlt: 'missing',
  vomErstellerEntfernt: 'removedByCreator',
});

/** Die Wahlen einer Datei mit Ausgang `choice` (Punkt 66); die erste ist die Vorgabe. */
const DATEI_WAHLEN = Object.freeze({ neueNehmen: 'takeNew', meineBehalten: 'keepMine' });

const DATEI_CODES = Object.freeze({
  kopieOhneName: 'aktualisierungKopieOhneName',
  ordnerFehlgeschlagen: 'aktualisierungOrdnerFehlgeschlagen',
});

/** Der Grund einer festgeschriebenen Standard-Maske. */
const GRUND_MASKEN_KOPIE = 'maskCopy';

// Höchste Nummer einer Kopie, bevor die Suche aufgibt.
const KOPIE_GRENZE = 999;

const istObjekt = (w) => !!w && typeof w === 'object' && !Array.isArray(w);
const ohneBom = (text) => String(text).replace(/^\uFEFF/, '');
const markenVon = (text) => datenbankMarken(extractFrontmatter(ohneBom(text)).data);
const istMaskeOderAbfrage = (text) => markenVon(text).some((m) => m === 'form' || m === 'query');
const schluessel = (rel) => pathCompareKey(rel);
const relativ = (wurzel, abs) => path.relative(path.resolve(wurzel), abs).split(path.sep).join('/');

/**
 * Prüft die Form der gelieferten Dateien und der Wahlen je Datei.
 *
 * @param {object} lieferung Die Lieferung mit `beschreibung.files`.
 * @param {Array<object>|undefined} wahl Die Wahl-Liste des Auftrags.
 * @returns {boolean}
 */
function dateienFormGut(lieferung, wahl) {
  const wahlGut = (wahl || []).every(
    (w) =>
      !istObjekt(w) ||
      w.datei === undefined ||
      (typeof w.datei === 'string' && Object.values(DATEI_WAHLEN).includes(w.wahl)),
  );
  if (!wahlGut) return false;
  if (lieferung.dateien === undefined) return true;
  if (!Array.isArray(lieferung.dateien)) return false;
  const files = new Map(
    lieferung.beschreibung.files
      .filter((f) => istObjekt(f) && typeof f.path === 'string')
      .map((f) => [schluessel(f.path), f.sha256]),
  );
  const gesehen = new Set();
  for (const d of lieferung.dateien) {
    if (!istObjekt(d) || typeof d.pfad !== 'string' || typeof d.text !== 'string') return false;
    // Vor jedem Datei-Zugriff die Segment-Prüfung des Pakets (E5), nicht erst in
    // der Planung: kein `..`, kein Segment mit führendem Punkt.
    if (pruefePfad(d.pfad) || paketArtVon(d.pfad) !== ART_MARKDOWN) return false;
    if (gesehen.has(schluessel(d.pfad))) return false;
    gesehen.add(schluessel(d.pfad));
    if (files.get(schluessel(d.pfad)) !== sha256(Buffer.from(d.text, 'utf8'))) return false;
    if (!istMaskeOderAbfrage(d.text)) return false;
  }
  return true;
}

// Der Stand einer Datei beim Empfänger: Prüfsumme über die Bytes und Text, oder
// `da: false`, wenn sie fehlt.
async function leseEmpfaenger(fsp, pfad) {
  let roh;
  try {
    roh = await fsp.readFile(pfad);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) return { da: false };
    throw err;
  }
  const bytes = Buffer.isBuffer(roh) ? roh : Buffer.from(String(roh), 'utf8');
  return { da: true, sha: sha256(bytes), text: bytes.toString('utf8') };
}

async function existiert(fsp, pfad) {
  try {
    await fsp.lstat(pfad);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') return false;
    throw err;
  }
}

// Der erste freie Name einer Kopie neben `pfad`; null, wenn keiner frei ist.
async function kopiePfad(fsp, pfad, belegt) {
  const ordner = path.dirname(pfad);
  for (let nummer = 1; nummer <= KOPIE_GRENZE; nummer++) {
    const name = kopierNameKandidat(path.basename(pfad), nummer);
    if (name === null) return null;
    const kandidat = path.join(ordner, name);
    if (belegt.has(pathCompareKey(kandidat)) || (await existiert(fsp, kandidat))) continue;
    belegt.add(pathCompareKey(kandidat));
    return kandidat;
  }
  return null;
}

// Der Text der Kopie: die eigene Fassung des Empfängers bei «neue nehmen», sonst
// die gelieferte (E6, Punkt 66).
function kopieText(e) {
  if (e.ausgang === DATEI_AUSGAENGE.kopieDaneben) return e.neu;
  return e.gewaehlt === DATEI_WAHLEN.neueNehmen ? e.gelesen : e.neu;
}

// Die Tabellen, deren Maske eine Kopie dieses Plans ist, und die Maske, die
// ohne die Kopien ihre Standard-Maske wäre; je Name der Tabelle.
async function standardMasken({ fsp, wurzel, sicht, tabellen, eintraege }) {
  const innere = sicht && sicht.status === 'ready' ? sicht.sicht : null;
  if (!innere) return {};
  const koepfe = markierteDateien(innere).tabellen;
  const kopfDer = (text) => {
    const marken = markenVon(text);
    if (!marken.includes('form')) return null;
    const tabelle = parseFormDefinition(extractFrontmatter(ohneBom(text)).data).table;
    return typeof tabelle === 'string' ? kopfZuAngabe(koepfe, tabelle) : null;
  };
  const betroffen = new Set();
  for (const e of eintraege)
    if (e.kopie) {
      const kopf = kopfDer(kopieText(e));
      if (kopf !== null) betroffen.add(pathCompareKey(kopf));
    }
  if (betroffen.size === 0) return {};
  const cache = createDatabaseCatalogCache();
  const { jeKopf } = await maskenZuordnung({ sicht: innere, fsp, cache });
  const standard = {};
  for (const [name, t] of Object.entries(tabellen)) {
    const k = pathCompareKey(t.pfad);
    if (!betroffen.has(k)) continue;
    const angelegt = eintraege
      .filter((e) => e.ausgang === DATEI_AUSGAENGE.angelegt && kopfDer(e.neu) !== null)
      .filter((e) => pathCompareKey(kopfDer(e.neu)) === k)
      .map((e) => e.ziel);
    const erste = [...(jeKopf.get(k) || []), ...angelegt].sort()[0];
    if (erste === undefined) continue;
    standard[name] = { maske: relativ(wurzel, erste).replace(/\.md$/i, '') };
  }
  return standard;
}

/**
 * Bestimmt die Lage der Masken- und Abfrage-Dateien (E6), gleich in Vorschau
 * und Anwenden.
 *
 * @param {object} p
 * @param {object} p.fsp Dateizugriff.
 * @param {string} p.wurzel Wurzel des Bereichs.
 * @param {object} p.merk Die gesehene Merk-Datei (`leseMerkStand`).
 * @param {object} p.lieferung Die Lieferung.
 * @param {Array<object>|undefined} p.wahl Die Wahl-Liste; gelesen werden die
 *   Einträge `{datei, wahl}`.
 * @param {object} p.sicht Antwort der Tabellen-Sicht.
 * @param {Object<string, {pfad: string}>} p.tabellen Die Tabellen der Merk-Datei.
 * @returns {Promise<object>} `{ok: true, eintraege, ordner, standard, signatur}`
 *   oder eine Abweisung; `signatur` deckt die Lage ohne Wahl.
 */
async function lageDerDateien({ fsp, wurzel, merk, lieferung, wahl, sicht, tabellen }) {
  const geliefert = Array.isArray(lieferung.dateien) ? lieferung.dateien : [];
  const gesehen = new Map(
    (Array.isArray(merk.inhalt.files) ? merk.inhalt.files : [])
      .filter((f) => istObjekt(f) && typeof f.path === 'string')
      .map((f) => [schluessel(f.path), f]),
  );
  // Jeder vorhandene Ordner eines gelieferten Pfades muss in der Wurzel liegen.
  const geprueft = await pruefeOrdner(
    fsp,
    wurzel,
    geliefert.map((d) => d.pfad),
  );
  if (!geprueft.ok) return geprueft;
  const gewaehlt = new Map(
    (wahl || []).filter((w) => istObjekt(w) && w.datei).map((w) => [schluessel(w.datei), w.wahl]),
  );
  const belegt = new Set(geliefert.map((d) => pathCompareKey(absolut(wurzel, d.pfad))));
  const eintraege = [];
  for (const d of geliefert) {
    const ziel = absolut(wurzel, d.pfad);
    const empf = await leseEmpfaenger(fsp, ziel);
    const m = gesehen.get(schluessel(d.pfad));
    const e = { pfad: d.pfad, ziel, neu: d.text, sha: empf.da ? empf.sha : null };
    if (empf.da) e.gelesen = empf.text;
    if (empf.da && empf.text === d.text) e.ausgang = DATEI_AUSGAENGE.gleich;
    else if (m && !empf.da) e.ausgang = DATEI_AUSGAENGE.fehlt;
    else if (m && empf.sha === m.sha256) e.ausgang = DATEI_AUSGAENGE.ersetzt;
    else if (m) e.ausgang = DATEI_AUSGAENGE.wahl;
    else e.ausgang = empf.da ? DATEI_AUSGAENGE.kopieDaneben : DATEI_AUSGAENGE.angelegt;
    if (e.ausgang === DATEI_AUSGAENGE.wahl)
      e.gewaehlt = gewaehlt.get(schluessel(d.pfad)) || DATEI_WAHLEN.neueNehmen;
    if (e.ausgang === DATEI_AUSGAENGE.wahl || e.ausgang === DATEI_AUSGAENGE.kopieDaneben) {
      e.kopie = await kopiePfad(fsp, ziel, belegt);
      if (e.kopie === null) return { ok: false, code: DATEI_CODES.kopieOhneName, datei: d.pfad };
    }
    eintraege.push(e);
  }
  const lieferPfade = new Set(geliefert.map((d) => schluessel(d.pfad)));
  for (const [k, f] of gesehen) {
    if (lieferPfade.has(k) || paketArtVon(f.path) !== ART_MARKDOWN) continue;
    // 3E-000269 (Review): Die Merk-Datei liegt im Bereich und ist von Hand
    // änderbar; ein Eintrag ohne sauberen Paket-Pfad (E5) wird nicht gelesen.
    if (pruefePfad(f.path)) continue;
    const empf = await leseEmpfaenger(fsp, absolut(wurzel, f.path));
    if (!empf.da || !istMaskeOderAbfrage(empf.text)) continue;
    eintraege.push({
      pfad: f.path,
      ausgang: DATEI_AUSGAENGE.vomErstellerEntfernt,
      sha: empf.sha,
    });
  }
  // Angelegt werden allein die Ordner der Dateien, die an ihrem Pfad entstehen.
  const ordner = await pruefeOrdner(
    fsp,
    wurzel,
    eintraege.filter((e) => e.ausgang === DATEI_AUSGAENGE.angelegt).map((e) => e.pfad),
  );
  if (!ordner.ok) return ordner;
  const standard = await standardMasken({ fsp, wurzel, sicht, tabellen, eintraege });
  const ohneWahl = eintraege.map((e) => [e.pfad, e.ausgang, e.sha, e.kopie || null]);
  const signatur = JSON.stringify({ eintraege: ohneWahl, ordner: ordner.ordner, standard });
  return { ok: true, eintraege, ordner: ordner.ordner, standard, signatur };
}

/**
 * Die Dateien des Auftrags aus der Lage, in der Gestalt der Klammer.
 *
 * @param {object} lage Ergebnis von `lageDerDateien`.
 * @returns {Array<object>}
 */
function dateienDesPlans(lage) {
  const plan = [];
  const ersetze = (e) => ({ pfad: e.ziel, tabelle: null, gelesen: e.gelesen, neu: e.neu });
  const lege = (pfad, neu) => ({ pfad, tabelle: null, gelesen: null, neu, anlegen: true });
  for (const e of lage.eintraege) {
    if (e.ausgang === DATEI_AUSGAENGE.ersetzt) plan.push(ersetze(e));
    else if (e.ausgang === DATEI_AUSGAENGE.angelegt) plan.push(lege(e.ziel, e.neu));
    else if (e.ausgang === DATEI_AUSGAENGE.kopieDaneben) plan.push(lege(e.kopie, e.neu));
    else if (e.ausgang === DATEI_AUSGAENGE.wahl) {
      if (e.gewaehlt === DATEI_WAHLEN.neueNehmen) plan.push(ersetze(e));
      plan.push(lege(e.kopie, kopieText(e)));
    }
  }
  return plan;
}

/**
 * Schreibt die Standard-Maske einer Tabelle fest, wenn die Lage sie verlangt und
 * die Definition nach den Angaben keine Angabe `form` trägt.
 *
 * @param {string} text Text der Kopf-Datei nach Schritten, Herkunft und Angaben.
 * @param {string} tabelle Name der Tabelle.
 * @param {{maske: string}|undefined} standard Eintrag der Lage.
 * @returns {{ok: true, text: string, bericht: object|null}|{ok: false, code: string}}
 */
function festschreibung(text, tabelle, standard) {
  if (!standard) return { ok: true, text, bericht: null };
  const daten = extractFrontmatter(text).data;
  const roh = istObjekt(daten) ? daten[DB_TABLE_KEY] : null;
  if (istObjekt(roh) && roh.form !== undefined) return { ok: true, text, bericht: null };
  const r = schreibeTabellenAngaben(text, [{ angabe: 'form', wert: standard.maske }]);
  if (!r.ok) return r;
  return {
    ok: true,
    text: r.text,
    bericht: { tabelle, maske: standard.maske, grund: GRUND_MASKEN_KOPIE },
  };
}

/**
 * Das sprachneutrale Ergebnis je Datei (E9) und die festgeschriebenen
 * Standard-Masken.
 *
 * @param {string} wurzel Wurzel des Bereichs.
 * @param {object} lage Ergebnis von `lageDerDateien`.
 * @param {Object<string, {standardMaske?: object|null}>} geplant Die geplanten Tabellen.
 * @returns {{paketDateien: Array<object>, standardMasken: Array<object>}}
 */
function ergebnisDerDateien(wurzel, lage, geplant) {
  const paketDateien = lage.eintraege.map((e) => {
    const r = { pfad: e.pfad, ausgang: e.ausgang };
    if (e.kopie) r.kopie = relativ(wurzel, e.kopie);
    if (e.ausgang === DATEI_AUSGAENGE.wahl) {
      r.meldung = {
        wahlen: Object.values(DATEI_WAHLEN),
        vorgabe: DATEI_WAHLEN.neueNehmen,
        gewaehlt: e.gewaehlt,
      };
      if (e.gewaehlt === DATEI_WAHLEN.meineBehalten) r.erneutGemeldet = true;
    }
    return r;
  });
  const standardMasken = Object.values(geplant)
    .map((g) => g.standardMaske)
    .filter((s) => !!s);
  return { paketDateien, standardMasken };
}

/**
 * Legt die fehlenden Ordner an, von oben nach unten, und trägt jeden selbst
 * angelegten in `angelegt` ein.
 *
 * @returns {Promise<{ok: true}|{ok: false, code: string, datei: string, grund: string}>}
 */
async function legeOrdnerAn(fsp, wurzel, ordner, angelegt) {
  for (const o of ordner) {
    try {
      await fsp.mkdir(absolut(wurzel, o));
      angelegt.push(o);
    } catch (err) {
      if (!err || err.code !== 'EEXIST')
        return {
          ok: false,
          code: DATEI_CODES.ordnerFehlgeschlagen,
          datei: o,
          grund: String(err && err.code),
        };
    }
  }
  return { ok: true };
}

/** Entfernt die selbst angelegten Ordner, die leer geblieben sind, von unten nach oben. */
async function entferneOrdner(fsp, wurzel, ordner) {
  const sortiert = [...ordner].sort((a, b) => b.split('/').length - a.split('/').length);
  for (const o of sortiert) {
    try {
      await fsp.rmdir(absolut(wurzel, o));
    } catch (err) {
      // Nicht leer oder schon fort: Der Ordner bleibt, wie er ist.
      void err;
    }
  }
}

module.exports = {
  DATEI_AUSGAENGE,
  DATEI_WAHLEN,
  DATEI_CODES,
  GRUND_MASKEN_KOPIE,
  dateienFormGut,
  lageDerDateien,
  dateienDesPlans,
  festschreibung,
  ergebnisDerDateien,
  legeOrdnerAn,
  entferneOrdner,
};
